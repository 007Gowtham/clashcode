package com.codearena.judge.service;

import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.judge.domain.Submission;
import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.SubmissionStatus;
import com.codearena.judge.domain.Verdict;
import com.codearena.judge.event.LeaderboardUpdateEvent;
import com.codearena.judge.event.SubmissionEvent;
import com.codearena.judge.metrics.JudgeMetricsService;
import com.codearena.judge.repository.SubmissionRepository;
import com.codearena.judge.sandbox.SandboxResult;
import com.codearena.judge.sandbox.SandboxRunner;
import com.codearena.problem.domain.ContestProblem;
import com.codearena.problem.domain.Problem;
import com.codearena.problem.domain.TestCase;
import com.codearena.problem.repository.ContestProblemRepository;
import com.codearena.problem.repository.ProblemRepository;
import com.codearena.problem.repository.TestCaseRepository;
import com.codearena.room.domain.Room;
import com.codearena.room.repository.RoomRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Judges one submission: mark RUNNING → run in the sandbox → save the verdict → notify.
 *
 * <p>The sandbox run (seconds) happens OUTSIDE any database transaction. The two short
 * transactions around it commit immediately, so the player gets the RUNNING update right away
 * and no DB connection is held while code executes.
 */
@Slf4j
@Service
public class JudgeService {

    private final SubmissionRepository submissionRepository;
    private final ProblemRepository problemRepository;
    private final TestCaseRepository testCaseRepository;
    private final ContestProblemRepository contestProblemRepository;
    private final UserRepository userRepository;
    private final RoomRepository roomRepository;
    private final SandboxRunner sandboxRunner;
    private final JudgeMetricsService metricsService;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;

    public JudgeService(SubmissionRepository submissionRepository,
                        ProblemRepository problemRepository,
                        TestCaseRepository testCaseRepository,
                        ContestProblemRepository contestProblemRepository,
                        UserRepository userRepository,
                        RoomRepository roomRepository,
                        SandboxRunner sandboxRunner,
                        JudgeMetricsService metricsService,
                        ApplicationEventPublisher eventPublisher,
                        ObjectMapper objectMapper,
                        PlatformTransactionManager transactionManager) {
        this.submissionRepository = submissionRepository;
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
        this.contestProblemRepository = contestProblemRepository;
        this.userRepository = userRepository;
        this.roomRepository = roomRepository;
        this.sandboxRunner = sandboxRunner;
        this.metricsService = metricsService;
        this.eventPublisher = eventPublisher;
        this.objectMapper = objectMapper;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** What the sandbox needs, loaded in the first short transaction. */
    private record JudgeJob(Submission submission, Problem problem, List<TestCase> testCases, int points) {}

    public void judge(UUID submissionId) {
        // 1. Mark RUNNING and load everything the sandbox needs (short transaction)
        JudgeJob job = tx.execute(status -> startJudging(submissionId));
        if (job == null) {
            return;
        }

        log.info("Judging submission {} (mode: {}, language: {}, cases: {})",
                submissionId, job.submission().getMode(), job.submission().getLanguage(), job.testCases().size());

        // 2. Run the code (no transaction, no DB connection held)
        SandboxResult result;
        try {
            result = sandboxRunner.execute(job.submission(), job.testCases(),
                    job.problem().getTimeLimitMs(), job.problem().getMemoryLimitMb());
        } catch (Exception e) {
            log.error("Sandbox crashed for submission {}", submissionId, e);
            result = SandboxResult.builder()
                    .verdict(Verdict.INTERNAL_ERROR)
                    .compilerOutput("The judge hit an unexpected problem. Please try again.")
                    .build();
        }

        metricsService.recordJudgeDuration(result.getRuntimeMs());
        metricsService.recordSubmission(result.getVerdict(), job.submission().getLanguage(), job.submission().getMode().name());

        // 3. Persist the verdict and publish events (short transaction; events fire after commit)
        SandboxResult finalResult = result;
        tx.executeWithoutResult(status -> finishJudging(submissionId, job, finalResult));
    }

    private JudgeJob startJudging(UUID submissionId) {
        Submission submission = submissionRepository.findById(submissionId).orElse(null);
        if (submission == null) {
            log.warn("Cannot judge submission: not found with ID {}", submissionId);
            return null;
        }

        metricsService.recordQueueWaitTime(System.currentTimeMillis() - submission.getCreatedAt().toEpochMilli());

        Problem problem = problemRepository.findById(submission.getProblemId()).orElse(null);
        if (problem == null) {
            log.error("Problem {} not found for submission {}", submission.getProblemId(), submissionId);
            markInternalError(submission, "Problem definition not found");
            return null;
        }

        submission.setStatus(SubmissionStatus.RUNNING);
        submission.setUpdatedAt(Instant.now());
        submissionRepository.save(submission);

        eventPublisher.publishEvent(SubmissionEvent.builder()
                .submissionId(submission.getId())
                .userId(submission.getUserId())
                .roomId(submission.getRoomId())
                .problemId(submission.getProblemId())
                .mode(submission.getMode())
                .status(SubmissionStatus.RUNNING)
                .build());

        // RUN executes only sample cases; SUBMIT executes all cases
        List<TestCase> testCases = submission.getMode() == SubmissionMode.RUN
                ? testCaseRepository.findByProblemIdAndIsSampleTrueOrderByOrderIndexAsc(problem.getId())
                : testCaseRepository.findByProblemIdOrderByOrderIndexAsc(problem.getId());

        // Contest submissions are worth the contest's points for that problem
        int points = problem.getPoints();
        if (submission.getRoomId() != null) {
            Optional<ContestProblem> cp = contestProblemRepository.findByRoomIdAndProblemId(submission.getRoomId(), problem.getId());
            if (cp.isPresent() && cp.get().getPoints() > 0) {
                points = cp.get().getPoints();
            }
        }

        return new JudgeJob(submission, problem, testCases, points);
    }

    private void finishJudging(UUID submissionId, JudgeJob job, SandboxResult result) {
        Submission submission = submissionRepository.findById(submissionId).orElse(job.submission());

        int score = submission.getMode() == SubmissionMode.SUBMIT && result.getVerdict() == Verdict.ACCEPTED
                ? job.points()
                : 0;

        submission.setStatus(SubmissionStatus.DONE);
        submission.setVerdict(result.getVerdict());
        submission.setScore(score);
        submission.setRuntimeMs(result.getRuntimeMs());
        submission.setMemoryKb(result.getMemoryKb());
        submission.setCompilerOutput(result.getCompilerOutput());
        submission.setFailedCaseIndex(result.getFailedCaseIndex());
        submission.setPassedCount(result.getPassedCount());
        submission.setTotalCount(result.getTotalCount());
        submission.setUpdatedAt(Instant.now());

        if (submission.getMode() == SubmissionMode.RUN && result.getSampleResults() != null) {
            try {
                submission.setSampleResultsJson(objectMapper.writeValueAsString(result.getSampleResults()));
            } catch (Exception e) {
                log.warn("Failed to serialize sample results for submission {}", submissionId, e);
            }
        }

        Submission saved = submissionRepository.save(submission);
        log.info("Judged submission {}: verdict={}, score={}, runtime={}ms, memory={}KB, passed={}/{}",
                saved.getId(), saved.getVerdict(), saved.getScore(), saved.getRuntimeMs(), saved.getMemoryKb(),
                saved.getPassedCount(), saved.getTotalCount());

        eventPublisher.publishEvent(SubmissionEvent.builder()
                .submissionId(saved.getId())
                .userId(saved.getUserId())
                .roomId(saved.getRoomId())
                .problemId(saved.getProblemId())
                .mode(saved.getMode())
                .status(SubmissionStatus.DONE)
                .verdict(saved.getVerdict())
                .score(saved.getScore())
                .runtimeMs(saved.getRuntimeMs())
                .memoryKb(saved.getMemoryKb())
                .compilerOutput(saved.getCompilerOutput())
                .failedCaseIndex(saved.getFailedCaseIndex())
                .passedCount(saved.getPassedCount())
                .totalCount(saved.getTotalCount())
                .sampleResults(result.getSampleResults())
                .build());

        // Live leaderboard nudge for contest submissions
        if (saved.getRoomId() != null && saved.getMode() == SubmissionMode.SUBMIT) {
            String username = userRepository.findById(saved.getUserId()).map(User::getUsername).orElse("Unknown");
            String roomCode = roomRepository.findById(saved.getRoomId()).map(Room::getRoomCode).orElse(null);

            Map<UUID, Integer> userBestScores = submissionRepository
                    .findByRoomIdAndModeAndVerdict(saved.getRoomId(), SubmissionMode.SUBMIT, Verdict.ACCEPTED)
                    .stream()
                    .filter(s -> s.getUserId().equals(saved.getUserId()))
                    .collect(Collectors.toMap(Submission::getProblemId, Submission::getScore, Math::max));
            int cumulativeScore = userBestScores.values().stream().mapToInt(Integer::intValue).sum();

            eventPublisher.publishEvent(LeaderboardUpdateEvent.builder()
                    .roomId(saved.getRoomId())
                    .roomCode(roomCode)
                    .userId(saved.getUserId())
                    .username(username)
                    .problemId(saved.getProblemId())
                    .score(cumulativeScore)
                    .verdict(saved.getVerdict())
                    .build());
        }
    }

    private void markInternalError(Submission submission, String message) {
        submission.setStatus(SubmissionStatus.DONE);
        submission.setVerdict(Verdict.INTERNAL_ERROR);
        submission.setCompilerOutput(message);
        submission.setUpdatedAt(Instant.now());
        submissionRepository.save(submission);

        eventPublisher.publishEvent(SubmissionEvent.builder()
                .submissionId(submission.getId())
                .userId(submission.getUserId())
                .roomId(submission.getRoomId())
                .problemId(submission.getProblemId())
                .mode(submission.getMode())
                .status(SubmissionStatus.DONE)
                .verdict(Verdict.INTERNAL_ERROR)
                .compilerOutput(message)
                .build());
    }
}
