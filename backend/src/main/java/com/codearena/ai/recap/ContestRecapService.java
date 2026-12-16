package com.codearena.ai.recap;

import com.codearena.ai.TenoraClient;
import com.codearena.ai.TenoraProperties;
import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.judge.domain.Submission;
import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.SubmissionStatus;
import com.codearena.judge.domain.Verdict;
import com.codearena.judge.dto.LeaderboardScoreDto;
import com.codearena.judge.repository.SubmissionRepository;
import com.codearena.judge.service.SubmissionService;
import com.codearena.problem.domain.ContestProblem;
import com.codearena.problem.domain.Problem;
import com.codearena.problem.repository.ContestProblemRepository;
import com.codearena.problem.repository.ProblemRepository;
import com.codearena.room.domain.Room;
import com.codearena.room.domain.RoomMode;
import com.codearena.room.domain.RoomStatus;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.repository.RoomRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * End-of-contest recap. ClashCode computes the numbers (standings, per-problem solve rates and
 * verdicts); Tenora only writes the words (headline, overview, highlights, advice).
 * The recap is stored, so revisiting a room's results never calls the AI again.
 */
@Slf4j
@Service
public class ContestRecapService {

    private final ContestRecapRepository recaps;
    private final RoomRepository rooms;
    private final RoomMemberRepository members;
    private final SubmissionRepository submissions;
    private final SubmissionService submissionService;
    private final ContestProblemRepository contestProblems;
    private final ProblemRepository problems;
    private final UserRepository users;
    private final TenoraClient tenora;
    private final TenoraProperties props;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    public ContestRecapService(ContestRecapRepository recaps, RoomRepository rooms, RoomMemberRepository members,
                               SubmissionRepository submissions, SubmissionService submissionService,
                               ContestProblemRepository contestProblems, ProblemRepository problems,
                               UserRepository users, TenoraClient tenora, TenoraProperties props,
                               ObjectMapper json, TransactionTemplate tx) {
        this.recaps = recaps;
        this.rooms = rooms;
        this.members = members;
        this.submissions = submissions;
        this.submissionService = submissionService;
        this.contestProblems = contestProblems;
        this.problems = problems;
        this.users = users;
        this.tenora = tenora;
        this.props = props;
        this.json = json;
        this.tx = tx;
    }

    /** Response for the results page: {status, stats, summary, error}. */
    public Map<String, Object> view(ContestRecap r) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", r.getStatus());
        out.put("stats", readTree(r.getStatsJson()));
        out.put("summary", readTree(r.getSummaryJson()));
        out.put("error", r.getError());
        out.put("updatedAt", r.getUpdatedAt());
        return out;
    }

    /** Returns the stored recap, creating it (and starting the AI job) the first time. Empty if the room has not ended. */
    public Optional<ContestRecap> getOrStart(UUID roomId) {
        Optional<ContestRecap> existing = recaps.findById(roomId);
        if (existing.isPresent()) {
            return existing;
        }
        Room room = rooms.findById(roomId).orElse(null);
        if (room == null || room.getStatus() != RoomStatus.ENDED) {
            return Optional.empty();
        }
        try {
            return Optional.of(create(room));
        } catch (DataIntegrityViolationException race) {
            return recaps.findById(roomId);  // another request created it first
        }
    }

    /** Re-run the AI part of a failed recap (the stats are recomputed too). */
    public Optional<ContestRecap> retry(UUID roomId) {
        Optional<ContestRecap> existing = recaps.findById(roomId);
        if (existing.isEmpty() || !ContestRecap.Status.FAILED.name().equals(existing.get().getStatus())) {
            return existing;
        }
        tx.executeWithoutResult(s -> recaps.deleteById(roomId));
        return getOrStart(roomId);
    }

    private ContestRecap create(Room room) {
        Map<String, Object> stats = computeStats(room);
        ContestRecap r = new ContestRecap();
        r.setRoomId(room.getId());
        r.setStatsJson(write(stats));

        if (((Number) stats.get("totalSubmissions")).intValue() == 0) {
            r.setStatus(ContestRecap.Status.SKIPPED.name());
            r.setError("No submissions, so there is nothing for the AI to recap.");
        } else if (!tenora.isEnabled()) {
            r.setStatus(ContestRecap.Status.FAILED.name());
            r.setError("AI service is not configured.");
        } else {
            try {
                r.setTenoraJobId(tenora.startContestSummary(tenoraRequest(room, stats)));
                r.setStatus(ContestRecap.Status.PENDING.name());
            } catch (Exception e) {
                log.warn("Could not start Tenora contest summary for room {}: {}", room.getId(), e.getMessage());
                r.setStatus(ContestRecap.Status.FAILED.name());
                r.setError("AI service unavailable: " + e.getMessage());
            }
        }
        return tx.execute(s -> recaps.saveAndFlush(r));
    }

    /** Polls Tenora for recaps still being written (polling was chosen over webhooks). */
    @Scheduled(fixedDelay = 4000, initialDelay = 10000)
    public void pollPending() {
        if (!tenora.isEnabled()) return;
        for (ContestRecap r : recaps.findByStatus(ContestRecap.Status.PENDING.name())) {
            try {
                JsonNode job = tenora.getJob(r.getTenoraJobId(), false);
                String status = job.path("status").asText();
                if ("succeeded".equals(status)) {
                    r.setSummaryJson(write(job.path("output").path("summary")));
                    r.setStatus(ContestRecap.Status.DONE.name());
                } else if ("failed".equals(status)) {
                    r.setStatus(ContestRecap.Status.FAILED.name());
                    r.setError(job.path("error").asText("AI summary failed"));
                } else if (r.getCreatedAt().isBefore(Instant.now().minus(Duration.ofMinutes(props.getJobTimeoutMinutes())))) {
                    r.setStatus(ContestRecap.Status.FAILED.name());
                    r.setError("AI summary timed out");
                } else {
                    continue;
                }
                tx.executeWithoutResult(s -> recaps.save(r));
            } catch (Exception e) {
                log.warn("Polling Tenora job {} failed: {}", r.getTenoraJobId(), e.getMessage());
            }
        }
    }

    // ---------------------------------------------------------------------
    // Stats
    // ---------------------------------------------------------------------

    Map<String, Object> computeStats(Room room) {
        UUID roomId = room.getId();
        Instant start = room.getStartedAt();
        List<Submission> subs = submissions.findByRoomIdAndModeOrderByCreatedAtAsc(roomId, SubmissionMode.SUBMIT).stream()
                .filter(s -> s.getStatus() == SubmissionStatus.DONE)
                .toList();
        Map<UUID, String> names = users.findAllById(subs.stream().map(Submission::getUserId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(User::getId, User::getUsername));

        // Per problem
        List<ContestProblem> cps = contestProblems.findByRoomIdOrderByOrderIndexAsc(roomId);
        Map<UUID, Problem> live = problems.findAllById(cps.stream().map(ContestProblem::getProblemId).toList())
                .stream().collect(Collectors.toMap(Problem::getId, Function.identity()));
        List<Map<String, Object>> problemStats = new ArrayList<>();
        for (ContestProblem cp : cps) {
            Problem p = live.get(cp.getProblemId());
            String title = cp.getFrozenTitle() != null ? cp.getFrozenTitle() : p != null ? p.getTitle() : "Problem";
            String difficulty = cp.getFrozenDifficulty() != null ? cp.getFrozenDifficulty()
                    : p != null ? p.getDifficulty().name() : "MEDIUM";
            List<Submission> ps = subs.stream().filter(s -> cp.getProblemId().equals(s.getProblemId())).toList();
            Set<UUID> attempted = ps.stream().map(Submission::getUserId).collect(Collectors.toSet());
            Set<UUID> solved = ps.stream().filter(s -> s.getVerdict() == Verdict.ACCEPTED)
                    .map(Submission::getUserId).collect(Collectors.toSet());
            Double firstSolve = ps.stream().filter(s -> s.getVerdict() == Verdict.ACCEPTED).findFirst()
                    .map(s -> start == null ? null : round1(Duration.between(start, s.getCreatedAt()).toSeconds() / 60.0))
                    .orElse(null);
            Map<String, Integer> verdicts = new LinkedHashMap<>();
            for (Submission s : ps) {
                verdicts.merge(shortVerdict(s.getVerdict()), 1, Integer::sum);
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("problemId", cp.getProblemId().toString());
            m.put("title", title);
            m.put("difficulty", difficulty.toUpperCase(Locale.ROOT));
            m.put("points", cp.getPoints());
            m.put("attempted", attempted.size());
            m.put("solved", solved.size());
            m.put("submissions", ps.size());
            m.put("solveRate", attempted.isEmpty() ? 0.0 : round1(100.0 * solved.size() / attempted.size()));
            m.put("firstSolveMinutes", firstSolve);
            m.put("verdicts", verdicts);
            m.put("hardest", false);
            problemStats.add(m);
        }
        problemStats.stream()
                .filter(m -> ((Number) m.get("attempted")).intValue() > 0)
                .min(Comparator.<Map<String, Object>>comparingDouble(m -> ((Number) m.get("solveRate")).doubleValue())
                        .thenComparing(m -> -((Number) m.get("submissions")).intValue()))
                .ifPresent(m -> m.put("hardest", true));

        // Top coders (individuals, also in squad rooms)
        Map<UUID, Map<UUID, Integer>> best = new HashMap<>();
        Map<UUID, Map<UUID, Instant>> firstAc = new HashMap<>();
        Map<UUID, Integer> tries = new HashMap<>();
        for (Submission s : subs) {
            tries.merge(s.getUserId(), 1, Integer::sum);
            if (s.getVerdict() == Verdict.ACCEPTED) {
                best.computeIfAbsent(s.getUserId(), k -> new HashMap<>()).merge(s.getProblemId(), s.getScore(), Math::max);
                firstAc.computeIfAbsent(s.getUserId(), k -> new HashMap<>()).putIfAbsent(s.getProblemId(), s.getCreatedAt());
            }
        }
        List<Map<String, Object>> coders = new ArrayList<>();
        for (UUID uid : tries.keySet()) {
            int score = best.getOrDefault(uid, Map.of()).values().stream().mapToInt(Integer::intValue).sum();
            Instant last = firstAc.getOrDefault(uid, Map.of()).values().stream().max(Comparator.naturalOrder()).orElse(null);
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("userId", uid.toString());
            c.put("username", names.getOrDefault(uid, "player"));
            c.put("score", score);
            c.put("solved", best.getOrDefault(uid, Map.of()).size());
            c.put("attempts", tries.get(uid));
            c.put("penaltyMinutes", last == null || start == null ? 0 : Duration.between(start, last).toMinutes());
            coders.add(c);
        }
        coders.sort(Comparator.<Map<String, Object>>comparingInt(c -> -((Number) c.get("score")).intValue())
                .thenComparingLong(c -> ((Number) c.get("penaltyMinutes")).longValue())
                .thenComparingInt(c -> ((Number) c.get("attempts")).intValue()));
        for (int i = 0; i < coders.size(); i++) coders.get(i).put("rank", i + 1);

        // Top squads (team rooms only; reuse the official squad standings)
        List<Map<String, Object>> squads = new ArrayList<>();
        if (room.getMode() == RoomMode.TEAM) {
            for (LeaderboardScoreDto row : submissionService.getRoomLeaderboard(roomId)) {
                if (row.getTeamId() == null) continue;
                Map<String, Object> sq = new LinkedHashMap<>();
                sq.put("rank", row.getRank());
                sq.put("teamName", row.getTeamName());
                sq.put("members", row.getMembers());
                sq.put("score", row.getScore());
                sq.put("solved", row.getSolvedCount());
                sq.put("attempts", row.getAttempts());
                squads.add(sq);
            }
        }

        Set<UUID> participants = new HashSet<>(tries.keySet());
        members.findByRoomId(roomId).forEach(m -> participants.add(m.getUserId()));

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("roomName", room.getRoomName());
        stats.put("mode", room.getMode().name());
        stats.put("durationMinutes", room.getDurationMinutes());
        stats.put("participants", participants.size());
        stats.put("totalSubmissions", subs.size());
        stats.put("accepted", (int) subs.stream().filter(s -> s.getVerdict() == Verdict.ACCEPTED).count());
        stats.put("topCoders", coders.stream().limit(5).toList());
        stats.put("topSquads", squads.stream().limit(3).toList());
        stats.put("problems", problemStats);
        return stats;
    }

    /** Tenora's ContestSummaryRequest (snake_case). */
    @SuppressWarnings("unchecked")
    private Map<String, Object> tenoraRequest(Room room, Map<String, Object> stats) {
        String name = room.getRoomName() == null ? "Contest" : room.getRoomName();
        List<Map<String, Object>> squads = (List<Map<String, Object>>) stats.get("topSquads");
        if (!squads.isEmpty()) {
            name += " (squad battle; squad standings: " + squads.stream()
                    .map(s -> "#" + s.get("rank") + " " + s.get("teamName") + " " + s.get("score") + " pts")
                    .collect(Collectors.joining(", ")) + ")";
        }
        List<Map<String, Object>> problemsOut = new ArrayList<>();
        for (Map<String, Object> p : (List<Map<String, Object>>) stats.get("problems")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("problem_id", p.get("problemId"));
            m.put("title", p.get("title"));
            m.put("difficulty", p.get("difficulty").toString().toLowerCase(Locale.ROOT));
            m.put("attempted", p.get("attempted"));
            m.put("solved", p.get("solved"));
            m.put("first_solve_minutes", p.get("firstSolveMinutes"));
            m.put("common_verdicts", p.get("verdicts"));
            problemsOut.add(m);
        }
        List<Map<String, Object>> top = new ArrayList<>();
        for (Map<String, Object> c : (List<Map<String, Object>>) stats.get("topCoders")) {
            top.add(Map.of("rank", c.get("rank"), "username", c.get("username"),
                    "solved", c.get("solved"), "penalty", c.get("penaltyMinutes")));
        }
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("contest_id", room.getId().toString());
        req.put("contest_name", name);
        req.put("duration_minutes", room.getDurationMinutes());
        req.put("participants", stats.get("participants"));
        req.put("problems", problemsOut);
        req.put("top", top);
        return req;
    }

    static String shortVerdict(Verdict v) {
        if (v == null) return "?";
        return switch (v) {
            case ACCEPTED -> "AC";
            case WRONG_ANSWER -> "WA";
            case TIME_LIMIT_EXCEEDED -> "TLE";
            case MEMORY_LIMIT_EXCEEDED -> "MLE";
            case RUNTIME_ERROR -> "RE";
            case COMPILE_ERROR -> "CE";
            case INTERNAL_ERROR -> "IE";
        };
    }

    private static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private JsonNode readTree(String s) {
        if (s == null) return null;
        try {
            return json.readTree(s);
        } catch (Exception e) {
            return null;
        }
    }
}
