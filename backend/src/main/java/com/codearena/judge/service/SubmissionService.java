package com.codearena.judge.service;

import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.judge.domain.Submission;
import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.SubmissionStatus;
import com.codearena.judge.domain.Verdict;
import com.codearena.judge.dto.AwardDto;
import com.codearena.judge.dto.CreateSubmissionRequest;
import com.codearena.judge.dto.LeaderboardScoreDto;
import com.codearena.judge.dto.RoomResultsDto;
import com.codearena.judge.dto.SubmissionResponse;
import com.codearena.judge.event.SubmissionEvent;
import com.codearena.judge.exception.RateLimitExceededException;
import com.codearena.judge.exception.SubmissionNotFoundException;
import com.codearena.judge.queue.JudgeQueue;
import com.codearena.judge.repository.SubmissionRepository;
import com.codearena.judge.sandbox.SampleResult;
import com.codearena.problem.domain.Problem;
import com.codearena.problem.domain.ProblemStatus;
import com.codearena.problem.exception.ProblemNotFoundException;
import com.codearena.problem.exception.ProblemRuleViolationException;
import com.codearena.problem.exception.UnauthorizedProblemActionException;
import com.codearena.problem.repository.ContestProblemRepository;
import com.codearena.problem.repository.ProblemRepository;
import com.codearena.room.domain.MemberStatus;
import com.codearena.room.domain.Room;
import com.codearena.room.domain.RoomMember;
import com.codearena.room.domain.RoomMode;
import com.codearena.room.domain.RoomStatus;
import com.codearena.room.domain.Team;
import com.codearena.room.exception.IllegalRoomStateException;
import com.codearena.room.exception.NotRoomMemberException;
import com.codearena.room.exception.RoomNotFoundException;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.repository.RoomRepository;
import com.codearena.room.repository.TeamRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class SubmissionService {

    private static final int RATE_LIMIT_SECONDS = 5;
    private static final int MAX_SUBMISSIONS_PER_PROBLEM = 50;

    private final SubmissionRepository submissionRepository;
    private final ProblemRepository problemRepository;
    private final ContestProblemRepository contestProblemRepository;
    private final RoomRepository roomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final TeamRepository teamRepository;
    private final UserRepository userRepository;
    private final JudgeQueue judgeQueue;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;

    /**
     * Ingests a new submission: validates rate limits and contest rules,
     * persists with PENDING status, and enqueues for judging after commit.
     * Code never runs inside the HTTP request thread.
     */
    @Transactional
    public SubmissionResponse createSubmission(CreateSubmissionRequest request, UUID userId) {
        // 1. Rate limits
        long recentSubmissions = submissionRepository.countByUserIdAndCreatedAtAfter(
                userId, Instant.now().minusSeconds(RATE_LIMIT_SECONDS));
        if (recentSubmissions > 0) {
            throw new RateLimitExceededException("Please wait at least " + RATE_LIMIT_SECONDS + " seconds between submissions");
        }

        long problemSubmissions = submissionRepository.countByUserIdAndProblemId(userId, request.getProblemId());
        if (problemSubmissions >= MAX_SUBMISSIONS_PER_PROBLEM) {
            throw new RateLimitExceededException("Maximum submission count (" + MAX_SUBMISSIONS_PER_PROBLEM + ") reached for this problem");
        }

        // 2. Problem and room rules
        Problem problem = problemRepository.findById(request.getProblemId())
                .orElseThrow(() -> new ProblemNotFoundException("Problem not found with ID: " + request.getProblemId()));

        if (request.getRoomId() != null) {
            Room room = roomRepository.findById(request.getRoomId())
                    .orElseThrow(() -> new RoomNotFoundException("Room not found with ID: " + request.getRoomId()));

            boolean isMember = roomMemberRepository.existsByRoomIdAndUserIdAndStatus(room.getId(), userId, MemberStatus.ACTIVE);
            boolean isAdmin = room.getAdminId().equals(userId);
            if (!isMember && !isAdmin) {
                throw new NotRoomMemberException("You are not an active member of room: " + room.getId());
            }

            if (room.getStatus() != RoomStatus.IN_PROGRESS
                    || (room.getEndsAt() != null && Instant.now().isAfter(room.getEndsAt()))) {
                throw new IllegalRoomStateException("Submissions are only accepted while the room contest is IN_PROGRESS");
            }

            // Only the problems picked for this contest count (no sneaking in other / draft problems)
            if (!contestProblemRepository.existsByRoomIdAndProblemId(room.getId(), problem.getId())) {
                throw new ProblemRuleViolationException("This problem is not part of this room's contest");
            }
        } else if (problem.getStatus() != ProblemStatus.PUBLISHED) {
            // Standalone practice: problem must be PUBLISHED
            throw new ProblemRuleViolationException("Cannot submit to problem that is not PUBLISHED");
        }

        // 3. Persist as PENDING
        Submission submission = Submission.builder()
                .userId(userId)
                .roomId(request.getRoomId())
                .problemId(request.getProblemId())
                .language(request.getLanguage())
                .sourceCode(request.getSourceCode().trim())
                .mode(request.getMode())
                .status(SubmissionStatus.PENDING)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        Submission saved = submissionRepository.saveAndFlush(submission);

        eventPublisher.publishEvent(SubmissionEvent.builder()
                .submissionId(saved.getId())
                .userId(saved.getUserId())
                .roomId(saved.getRoomId())
                .problemId(saved.getProblemId())
                .mode(saved.getMode())
                .status(SubmissionStatus.PENDING)
                .build());

        // 4. Hand off to the judge only after the row is committed (worker must be able to read it)
        final UUID finalSubmissionId = saved.getId();
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    judgeQueue.publish(finalSubmissionId);
                }
            });
        } else {
            judgeQueue.publish(finalSubmissionId);
        }

        log.info("Created submission {} (mode: {}, language: {}) for user {}",
                saved.getId(), saved.getMode(), saved.getLanguage(), userId);

        return toResponse(saved, usernames(List.of(saved)), false);
    }

    @Transactional(readOnly = true)
    public SubmissionResponse getSubmission(UUID submissionId, UUID userId, boolean isGlobalAdmin) {
        Submission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> new SubmissionNotFoundException("Submission not found with ID: " + submissionId));

        boolean isAuthor = submission.getUserId().equals(userId);
        boolean isRoomAdmin = false;
        if (submission.getRoomId() != null) {
            isRoomAdmin = roomRepository.findById(submission.getRoomId())
                    .map(r -> r.getAdminId().equals(userId))
                    .orElse(false);
        }

        if (!isAuthor && !isRoomAdmin && !isGlobalAdmin) {
            throw new UnauthorizedProblemActionException("You are not authorized to view this submission");
        }

        return toResponse(submission, usernames(List.of(submission)), true);
    }

    @Transactional(readOnly = true)
    public Page<SubmissionResponse> listUserSubmissions(UUID userId, Pageable pageable) {
        Page<Submission> page = submissionRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);
        Map<UUID, String> names = usernames(page.getContent());
        return page.map(s -> toResponse(s, names, false));
    }

    @Transactional(readOnly = true)
    public Page<SubmissionResponse> listRoomSubmissions(UUID roomId, UUID userId, Pageable pageable) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new RoomNotFoundException("Room not found: " + roomId));

        boolean isMember = roomMemberRepository.existsByRoomIdAndUserIdAndStatus(roomId, userId, MemberStatus.ACTIVE);
        boolean isAdmin = room.getAdminId().equals(userId);
        if (!isMember && !isAdmin) {
            throw new NotRoomMemberException("You are not an active member of room: " + roomId);
        }

        Page<Submission> page;
        Optional<RoomMember> currentMember = roomMemberRepository.findByRoomIdAndUserId(roomId, userId);
        if (room.getMode() == RoomMode.TEAM && currentMember.isPresent() && currentMember.get().getTeamId() != null) {
            // TEAM: squad-mates see each other's submissions
            List<UUID> teamUserIds = roomMemberRepository.findByTeamId(currentMember.get().getTeamId()).stream()
                    .map(RoomMember::getUserId)
                    .toList();
            page = submissionRepository.findByRoomIdAndModeAndUserIdInOrderByCreatedAtDesc(
                    roomId, SubmissionMode.SUBMIT, teamUserIds, pageable);
        } else {
            // SOLO (or unassigned/admin): own submissions only
            page = submissionRepository.findByRoomIdAndModeAndUserIdOrderByCreatedAtDesc(
                    roomId, SubmissionMode.SUBMIT, userId, pageable);
        }
        Map<UUID, String> names = usernames(page.getContent());
        return page.map(s -> toResponse(s, names, false));
    }

    /** Live leaderboard: players (SOLO) or squads (TEAM), best score per problem. */
    @Transactional(readOnly = true)
    public List<LeaderboardScoreDto> getRoomLeaderboard(UUID roomId) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new RoomNotFoundException("Room not found: " + roomId));
        List<Submission> submits = submissionRepository.findByRoomIdAndModeOrderByCreatedAtAsc(roomId, SubmissionMode.SUBMIT);
        return computeStandings(room, submits, usernames(submits));
    }

    /** Final results: standings + fun awards. Visible to anyone who was in the room. */
    @Transactional(readOnly = true)
    public RoomResultsDto getRoomResults(UUID roomId, UUID viewerId) {
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new RoomNotFoundException("Room not found: " + roomId));

        boolean wasMember = roomMemberRepository.findByRoomIdAndUserId(roomId, viewerId).isPresent();
        if (!wasMember && !room.getAdminId().equals(viewerId)) {
            throw new NotRoomMemberException("You were not part of room: " + roomId);
        }

        List<Submission> submits = submissionRepository.findByRoomIdAndModeOrderByCreatedAtAsc(roomId, SubmissionMode.SUBMIT)
                .stream()
                .filter(s -> s.getStatus() == SubmissionStatus.DONE)
                .toList();
        Map<UUID, String> names = usernames(submits);

        int accepted = (int) submits.stream().filter(s -> s.getVerdict() == Verdict.ACCEPTED).count();

        return RoomResultsDto.builder()
                .roomId(room.getId())
                .roomName(room.getRoomName())
                .mode(room.getMode().name())
                .status(room.getStatus().name())
                .standings(computeStandings(room, submits, names))
                .awards(computeAwards(room, submits, names))
                .totalSubmissions(submits.size())
                .acceptedSubmissions(accepted)
                .problemCount(contestProblemRepository.findByRoomIdOrderByOrderIndexAsc(roomId).size())
                .build();
    }

    // ---------------------------------------------------------------------
    // Standings
    // ---------------------------------------------------------------------

    /** Aggregated stats for one leaderboard row (a player or a squad). */
    private static final class Tally {
        final Map<UUID, Integer> bestScoreByProblem = new HashMap<>();
        final Map<UUID, Instant> firstAcceptByProblem = new HashMap<>();
        int attempts;

        void add(Submission s) {
            attempts++;
            if (s.getVerdict() == Verdict.ACCEPTED) {
                bestScoreByProblem.merge(s.getProblemId(), s.getScore(), Math::max);
                firstAcceptByProblem.merge(s.getProblemId(), s.getCreatedAt(), (a, b) -> a.isBefore(b) ? a : b);
            }
        }

        int score() {
            return bestScoreByProblem.values().stream().mapToInt(Integer::intValue).sum();
        }

        Instant lastAccepted() {
            return firstAcceptByProblem.values().stream().max(Comparator.naturalOrder()).orElse(null);
        }
    }

    private List<LeaderboardScoreDto> computeStandings(Room room, List<Submission> submits, Map<UUID, String> names) {
        List<RoomMember> members = roomMemberRepository.findByRoomId(room.getId());
        List<LeaderboardScoreDto> rows = new ArrayList<>();

        if (room.getMode() == RoomMode.TEAM) {
            Map<UUID, UUID> teamOfUser = new HashMap<>();
            Map<UUID, List<String>> teamMembers = new HashMap<>();
            Set<UUID> memberIds = members.stream().map(RoomMember::getUserId).collect(Collectors.toSet());
            Map<UUID, String> memberNames = usernamesById(memberIds);
            for (RoomMember m : members) {
                if (m.getTeamId() != null) {
                    teamOfUser.put(m.getUserId(), m.getTeamId());
                    teamMembers.computeIfAbsent(m.getTeamId(), k -> new ArrayList<>())
                            .add(memberNames.getOrDefault(m.getUserId(), "Player"));
                }
            }

            Map<UUID, Tally> byTeam = new LinkedHashMap<>();
            for (Team t : teamRepository.findByRoomId(room.getId())) {
                byTeam.put(t.getId(), new Tally());
            }
            for (Submission s : submits) {
                UUID teamId = teamOfUser.get(s.getUserId());
                if (teamId != null) {
                    byTeam.computeIfAbsent(teamId, k -> new Tally()).add(s);
                }
            }

            Map<UUID, String> teamNames = teamRepository.findByRoomId(room.getId()).stream()
                    .collect(Collectors.toMap(Team::getId, Team::getName));
            byTeam.forEach((teamId, tally) -> rows.add(LeaderboardScoreDto.builder()
                    .teamId(teamId)
                    .teamName(teamNames.getOrDefault(teamId, "Squad"))
                    .username(teamNames.getOrDefault(teamId, "Squad"))
                    .members(teamMembers.getOrDefault(teamId, List.of()))
                    .score(tally.score())
                    .solvedCount(tally.bestScoreByProblem.size())
                    .attempts(tally.attempts)
                    .lastAcceptedAt(tally.lastAccepted())
                    .penaltyMinutes(minutesSinceStart(room, tally.lastAccepted()))
                    .build()));
        } else {
            Map<UUID, Tally> byUser = new LinkedHashMap<>();
            // Everyone who played shows up, even with 0 points
            for (RoomMember m : members) {
                if (m.getStatus() != MemberStatus.DISQUALIFIED) {
                    byUser.put(m.getUserId(), new Tally());
                }
            }
            for (Submission s : submits) {
                byUser.computeIfAbsent(s.getUserId(), k -> new Tally()).add(s);
            }
            Map<UUID, String> allNames = new HashMap<>(names);
            allNames.putAll(usernamesById(byUser.keySet()));
            byUser.forEach((userId, tally) -> rows.add(LeaderboardScoreDto.builder()
                    .userId(userId)
                    .username(allNames.getOrDefault(userId, "Player"))
                    .score(tally.score())
                    .solvedCount(tally.bestScoreByProblem.size())
                    .attempts(tally.attempts)
                    .lastAcceptedAt(tally.lastAccepted())
                    .penaltyMinutes(minutesSinceStart(room, tally.lastAccepted()))
                    .build()));
        }

        // Higher score first; then whoever finished their solves earlier; then fewer attempts
        rows.sort(Comparator.comparingInt(LeaderboardScoreDto::getScore).reversed()
                .thenComparing(LeaderboardScoreDto::getPenaltyMinutes, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparingInt(LeaderboardScoreDto::getAttempts)
                .thenComparing(r -> Objects.toString(r.getUsername(), "")));

        for (int i = 0; i < rows.size(); i++) {
            rows.get(i).setRank(i + 1);
        }
        return rows;
    }

    private Long minutesSinceStart(Room room, Instant at) {
        if (at == null || room.getStartedAt() == null) {
            return null;
        }
        return Math.max(0, Duration.between(room.getStartedAt(), at).toMinutes());
    }

    // ---------------------------------------------------------------------
    // Fun awards
    // ---------------------------------------------------------------------

    private List<AwardDto> computeAwards(Room room, List<Submission> submits, Map<UUID, String> names) {
        List<AwardDto> awards = new ArrayList<>();
        List<Submission> accepted = submits.stream().filter(s -> s.getVerdict() == Verdict.ACCEPTED).toList();
        Function<UUID, String> name = id -> names.getOrDefault(id, "Mystery coder");

        // First Blood: earliest accepted solution
        accepted.stream().min(Comparator.comparing(Submission::getCreatedAt)).ifPresent(s -> {
            Long minutes = minutesSinceStart(room, s.getCreatedAt());
            awards.add(AwardDto.builder()
                    .key("FIRST_BLOOD")
                    .title("First Blood")
                    .description("Landed the very first accepted solution. The crowd gasped.")
                    .userId(s.getUserId()).username(name.apply(s.getUserId()))
                    .value(minutes == null ? "first!" : minutes + " min in")
                    .build());
        });

        // Speed Demon: fastest accepted runtime
        accepted.stream().filter(s -> s.getRuntimeMs() > 0).min(Comparator.comparingLong(Submission::getRuntimeMs)).ifPresent(s ->
                awards.add(AwardDto.builder()
                        .key("SPEED_DEMON")
                        .title("Speed Demon")
                        .description("Fastest accepted code. Blink and you missed it.")
                        .userId(s.getUserId()).username(name.apply(s.getUserId()))
                        .value(s.getRuntimeMs() + " ms")
                        .build()));

        // Memory Monk: lightest accepted solution
        accepted.stream().filter(s -> s.getMemoryKb() > 0).min(Comparator.comparingLong(Submission::getMemoryKb)).ifPresent(s ->
                awards.add(AwardDto.builder()
                        .key("MEMORY_MONK")
                        .title("Memory Monk")
                        .description("Smallest memory footprint. Lives a minimalist lifestyle.")
                        .userId(s.getUserId()).username(name.apply(s.getUserId()))
                        .value(String.format(Locale.ROOT, "%.1f MB", s.getMemoryKb() / 1024.0))
                        .build()));

        // Clutch: accepted in the last 3 minutes
        if (room.getEndsAt() != null) {
            Instant clutchFrom = room.getEndsAt().minus(Duration.ofMinutes(3));
            accepted.stream()
                    .filter(s -> !s.getCreatedAt().isBefore(clutchFrom))
                    .max(Comparator.comparing(Submission::getCreatedAt))
                    .ifPresent(s -> awards.add(AwardDto.builder()
                            .key("CLUTCH")
                            .title("Clutch Master")
                            .description("Scored with the clock nearly at zero. Ice in the veins.")
                            .userId(s.getUserId()).username(name.apply(s.getUserId()))
                            .value(Duration.between(s.getCreatedAt(), room.getEndsAt()).toSeconds() + "s left")
                            .build()));
        }

        Map<UUID, Long> attemptsByUser = submits.stream()
                .collect(Collectors.groupingBy(Submission::getUserId, Collectors.counting()));
        Map<UUID, Long> acceptedByUser = accepted.stream()
                .collect(Collectors.groupingBy(Submission::getUserId, Collectors.counting()));

        // Sharpshooter: best accepted / attempts ratio
        acceptedByUser.entrySet().stream()
                .max(Comparator.<Map.Entry<UUID, Long>>comparingDouble(e -> e.getValue() / (double) attemptsByUser.get(e.getKey()))
                        .thenComparingLong(Map.Entry::getValue))
                .ifPresent(e -> {
                    long pct = Math.round(100.0 * e.getValue() / attemptsByUser.get(e.getKey()));
                    awards.add(AwardDto.builder()
                            .key("SHARPSHOOTER")
                            .title("Sharpshooter")
                            .description("Best accuracy in the room. Rarely misses.")
                            .userId(e.getKey()).username(name.apply(e.getKey()))
                            .value(pct + "% accuracy")
                            .build());
                });

        // Never Give Up: most attempts (3+)
        attemptsByUser.entrySet().stream()
                .filter(e -> e.getValue() >= 3)
                .max(Map.Entry.comparingByValue())
                .ifPresent(e -> awards.add(AwardDto.builder()
                        .key("NEVER_GIVE_UP")
                        .title("Never Give Up")
                        .description("Most submissions. Determination level: legendary.")
                        .userId(e.getKey()).username(name.apply(e.getKey()))
                        .value(e.getValue() + " tries")
                        .build()));

        // Bug Collector: most wrong answers (2+)
        submits.stream()
                .filter(s -> s.getVerdict() == Verdict.WRONG_ANSWER)
                .collect(Collectors.groupingBy(Submission::getUserId, Collectors.counting()))
                .entrySet().stream()
                .filter(e -> e.getValue() >= 2)
                .max(Map.Entry.comparingByValue())
                .ifPresent(e -> awards.add(AwardDto.builder()
                        .key("BUG_COLLECTOR")
                        .title("Bug Collector")
                        .description("Found the most wrong answers. Every bug is a lesson, right?")
                        .userId(e.getKey()).username(name.apply(e.getKey()))
                        .value(e.getValue() + " bugs")
                        .build()));

        return awards;
    }

    // ---------------------------------------------------------------------
    // Mapping
    // ---------------------------------------------------------------------

    private Map<UUID, String> usernames(Collection<Submission> submissions) {
        return usernamesById(submissions.stream().map(Submission::getUserId).collect(Collectors.toSet()));
    }

    private Map<UUID, String> usernamesById(Collection<UUID> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return userRepository.findAllById(new HashSet<>(ids)).stream()
                .collect(Collectors.toMap(User::getId, User::getUsername));
    }

    /**
     * @param withRanking compute speed / memory percentiles (single-submission views only —
     *                    it costs a few count queries).
     */
    private SubmissionResponse toResponse(Submission s, Map<UUID, String> names, boolean withRanking) {
        List<SampleResult> sampleResults = null;
        if (s.getSampleResultsJson() != null && !s.getSampleResultsJson().isBlank()) {
            try {
                sampleResults = objectMapper.readValue(s.getSampleResultsJson(), new TypeReference<>() {});
            } catch (Exception e) {
                log.warn("Failed to deserialize sample results for submission {}", s.getId(), e);
            }
        }

        Integer runtimePercentile = null;
        Integer memoryPercentile = null;
        if (withRanking && s.getMode() == SubmissionMode.SUBMIT && s.getVerdict() == Verdict.ACCEPTED) {
            long total = submissionRepository.countByProblemIdAndLanguageAndModeAndVerdict(
                    s.getProblemId(), s.getLanguage(), SubmissionMode.SUBMIT, Verdict.ACCEPTED);
            long others = Math.max(0, total - 1);
            if (others == 0) {
                runtimePercentile = 100;
                memoryPercentile = 100;
            } else {
                long slower = submissionRepository.countByProblemIdAndLanguageAndModeAndVerdictAndRuntimeMsGreaterThan(
                        s.getProblemId(), s.getLanguage(), SubmissionMode.SUBMIT, Verdict.ACCEPTED, s.getRuntimeMs());
                long heavier = submissionRepository.countByProblemIdAndLanguageAndModeAndVerdictAndMemoryKbGreaterThan(
                        s.getProblemId(), s.getLanguage(), SubmissionMode.SUBMIT, Verdict.ACCEPTED, s.getMemoryKb());
                runtimePercentile = (int) Math.round(100.0 * slower / others);
                memoryPercentile = (int) Math.round(100.0 * heavier / others);
            }
        }

        return SubmissionResponse.builder()
                .id(s.getId())
                .userId(s.getUserId())
                .username(names.getOrDefault(s.getUserId(), "Unknown"))
                .roomId(s.getRoomId())
                .problemId(s.getProblemId())
                .language(s.getLanguage())
                .mode(s.getMode())
                .status(s.getStatus())
                .verdict(s.getVerdict())
                .score(s.getScore())
                .runtimeMs(s.getRuntimeMs())
                .memoryKb(s.getMemoryKb())
                .compilerOutput(s.getCompilerOutput())
                .failedCaseIndex(s.getFailedCaseIndex())
                .passedCount(s.getPassedCount())
                .totalCount(s.getTotalCount())
                .runtimePercentile(runtimePercentile)
                .memoryPercentile(memoryPercentile)
                .sampleResults(sampleResults)
                .createdAt(s.getCreatedAt())
                .build();
    }
}
