package com.codearena.ai.validation;

import com.codearena.judge.domain.Submission;
import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.Verdict;
import com.codearena.judge.sandbox.SampleResult;
import com.codearena.judge.sandbox.SandboxResult;
import com.codearena.judge.sandbox.SandboxRunner;
import com.codearena.problem.domain.ProgrammingLanguage;
import com.codearena.problem.domain.TestCase;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Runs a Tenora-generated reference solution through the real judge sandbox.
 *
 * <p>A validation run is a system run: it is never saved as a {@link Submission}, has no user or
 * room, and so can never count toward a contest or a leaderboard. Runs live in memory for an hour.
 */
@Slf4j
@Service
public class ValidationRunService {

    static final int TIME_LIMIT_MS = 5_000;
    static final int MEMORY_LIMIT_MB = 256;
    private static final Duration KEEP = Duration.ofHours(1);
    private static final int MAX_TESTS = 50;

    public record TestIn(String input, String expectedOutput) {}

    public record FailedTest(int index, String verdict, String expected, String actual) {}

    /** Mutable state of one run; read by the GET endpoint while the executor fills it in. */
    public static final class Run {
        final Instant createdAt = Instant.now();
        volatile String status = "PENDING";
        volatile boolean passed;
        volatile String message = "";
        volatile List<FailedTest> failedTests = List.of();

        public Map<String, Object> toJson() {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("status", status);
            out.put("passed", passed);
            out.put("message", message);
            out.put("failedTests", failedTests);
            return out;
        }
    }

    private final SandboxRunner sandboxRunner;
    private final Map<String, Run> runs = new ConcurrentHashMap<>();
    // One at a time: validation must never starve real contest submissions of judge capacity.
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "tenora-validation");
        t.setDaemon(true);
        return t;
    });

    public ValidationRunService(SandboxRunner sandboxRunner) {
        this.sandboxRunner = sandboxRunner;
    }

    public String start(String language, String code, List<TestIn> tests) {
        ProgrammingLanguage lang = parseLanguage(language);
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("code is empty");
        }
        if (tests == null || tests.isEmpty() || tests.size() > MAX_TESTS) {
            throw new IllegalArgumentException("between 1 and " + MAX_TESTS + " tests are required");
        }
        runs.entrySet().removeIf(e -> e.getValue().createdAt.isBefore(Instant.now().minus(KEEP)));

        String runId = UUID.randomUUID().toString();
        Run run = new Run();
        runs.put(runId, run);
        executor.submit(() -> execute(runId, run, lang, code, tests));
        return runId;
    }

    public Run get(String runId) {
        return runs.get(runId);
    }

    private void execute(String runId, Run run, ProgrammingLanguage lang, String code, List<TestIn> tests) {
        run.status = "RUNNING";
        try {
            // Transient: never persisted, so it cannot reach a leaderboard.
            Submission system = Submission.builder()
                    .id(UUID.randomUUID())
                    .language(lang)
                    .sourceCode(code)
                    .mode(SubmissionMode.RUN)  // RUN = judge every case and keep each output
                    .build();
            List<TestCase> cases = new ArrayList<>();
            for (int i = 0; i < tests.size(); i++) {
                TestIn t = tests.get(i);
                cases.add(TestCase.builder()
                        .input(t.input() == null ? "" : t.input())
                        .expectedOutput(t.expectedOutput() == null ? "" : t.expectedOutput())
                        .isSample(true)
                        .orderIndex(i)
                        .build());
            }

            SandboxResult result = sandboxRunner.execute(system, cases, TIME_LIMIT_MS, MEMORY_LIMIT_MB);

            List<FailedTest> failed = new ArrayList<>();
            for (SampleResult r : result.getSampleResults()) {
                if (!r.isPassed()) {
                    failed.add(new FailedTest(r.getOrderIndex() - 1,
                            r.getVerdict() != null ? r.getVerdict() : Verdict.WRONG_ANSWER.name(),
                            cap(r.getExpectedOutput()), cap(r.getActualOutput())));
                }
            }
            boolean passed = result.getVerdict() == Verdict.ACCEPTED && failed.isEmpty();
            if (!passed && failed.isEmpty()) {
                // Compile error or a sandbox failure before any case ran
                failed.add(new FailedTest(0, result.getVerdict() == null ? "INTERNAL_ERROR" : result.getVerdict().name(),
                        "", cap(result.getCompilerOutput())));
            }
            run.failedTests = failed;
            run.passed = passed;
            run.message = passed
                    ? "All " + cases.size() + " tests passed"
                    : failed.size() + " of " + cases.size() + " tests failed ("
                        + (result.getVerdict() == null ? "?" : result.getVerdict().name()) + ")"
                        + (result.getCompilerOutput() != null ? ": " + cap(result.getCompilerOutput()) : "");
            log.info("Tenora validation run {} finished: passed={}, {} failed of {}", runId, passed, failed.size(), cases.size());
        } catch (Exception e) {
            log.error("Tenora validation run {} crashed", runId, e);
            run.passed = false;
            run.message = "Judge error: " + e.getMessage();
            run.failedTests = List.of(new FailedTest(0, "INTERNAL_ERROR", "", ""));
        } finally {
            run.status = "DONE";
        }
    }

    static ProgrammingLanguage parseLanguage(String language) {
        String l = language == null ? "" : language.trim().toLowerCase(Locale.ROOT);
        return switch (l) {
            case "python", "python3", "py" -> ProgrammingLanguage.PYTHON;
            case "java" -> ProgrammingLanguage.JAVA;
            case "cpp", "c++" -> ProgrammingLanguage.CPP;
            case "javascript", "js" -> ProgrammingLanguage.JAVASCRIPT;
            default -> throw new IllegalArgumentException("Unsupported language: " + language);
        };
    }

    private static String cap(String s) {
        if (s == null) return "";
        return s.length() > 500 ? s.substring(0, 500) + "…" : s;
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
