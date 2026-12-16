package com.codearena.judge.sandbox;

import com.codearena.judge.domain.Submission;
import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.Verdict;
import com.codearena.problem.comparator.OutputComparator;
import com.codearena.problem.domain.ProgrammingLanguage;
import com.codearena.problem.domain.TestCase;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Runs a submission inside ONE short-lived, network-less Docker container.
 *
 * <p>The container (see docker/cc-judge.sh) compiles once and then runs every test case,
 * timing each one with GNU time from inside the container. So the reported runtime and peak
 * memory reflect the player's program, not Docker start-up, and a submission needs one
 * container launch instead of one per test case.
 *
 * <p>Docker is reached through the {@code docker} CLI. In docker-compose {@code DOCKER_HOST}
 * points at the private judge-dind daemon, so player code never touches the host's Docker.
 */
@Slf4j
@Component
@Primary
@ConditionalOnProperty(name = "clashcode.judge.docker.enabled", havingValue = "true", matchIfMissing = true)
public class DockerSandboxRunner implements SandboxRunner {

    private static final int MAX_OUTPUT_BYTES = 64 * 1024;      // per file we read back
    private static final int COMPILE_BUDGET_SECONDS = 25;
    private static final int MAX_CONTAINER_SECONDS = 180;
    /** Extra container memory so the JVM's own overhead doesn't count against Java players. */
    private static final int JAVA_EXTRA_MB = 256;
    private static final int DEFAULT_EXTRA_MB = 64;

    private static final Pattern JAVA_PUBLIC_CLASS = Pattern.compile("public\\s+class\\s+([A-Za-z0-9_]+)");
    private static final Pattern JAVA_ANY_CLASS = Pattern.compile("class\\s+([A-Za-z0-9_]+)");

    @Value("${clashcode.judge.images.java:clashcode/java:runner}")
    private String javaImage;

    @Value("${clashcode.judge.images.python:clashcode/python:runner}")
    private String pythonImage;

    @Value("${clashcode.judge.images.cpp:clashcode/cpp:runner}")
    private String cppImage;

    @Value("${clashcode.judge.images.javascript:clashcode/javascript:runner}")
    private String jsImage;

    /** Where per-submission workspaces are created. Must resolve to the same path for the judge daemon. */
    @Value("${clashcode.judge.workdir:${java.io.tmpdir}}")
    private String workdir;

    @Override
    public SandboxResult execute(Submission submission, List<TestCase> testCases, int timeLimitMs, int memoryLimitMb) {
        long startTime = System.currentTimeMillis();
        Path hostDir = null;
        String containerName = "judge-" + submission.getId().toString().substring(0, 12) + "-" + (System.nanoTime() % 100000);

        try {
            // 1. Workspace layout: src/, cases/NNN.in, out/, build/
            Path base = Paths.get(workdir);
            Files.createDirectories(base);
            hostDir = Files.createTempDirectory(base, "clashcode-judge-" + submission.getId() + "-");
            Path srcDir = Files.createDirectories(hostDir.resolve("src"));
            Path casesDir = Files.createDirectories(hostDir.resolve("cases"));
            Path outDir = Files.createDirectories(hostDir.resolve("out"));
            Path buildDir = Files.createDirectories(hostDir.resolve("build"));

            String preparedCode = prepareSourceCode(submission.getLanguage(), submission.getSourceCode());
            String filename = resolveFilename(submission.getLanguage(), preparedCode);
            String javaClassName = resolveJavaClassName(preparedCode);
            Files.writeString(srcDir.resolve(filename), preparedCode, StandardCharsets.UTF_8);

            for (int i = 0; i < testCases.size(); i++) {
                String input = testCases.get(i).getInput();
                Files.writeString(casesDir.resolve(caseFile(i)), input == null ? "" : input, StandardCharsets.UTF_8);
            }

            // The sandbox runs as an unprivileged user: let it write results and build output.
            makeWorldWritable(hostDir, srcDir, casesDir, outDir, buildDir);

            // 2. Launch one container for the whole submission
            boolean stopOnError = submission.getMode() == SubmissionMode.SUBMIT;
            double caseTimeoutSeconds = timeLimitMs / 1000.0 + 0.2;   // small grace for scheduler jitter
            int extraMb = submission.getLanguage() == ProgrammingLanguage.JAVA ? JAVA_EXTRA_MB : DEFAULT_EXTRA_MB;
            long containerBudgetSeconds = Math.min(MAX_CONTAINER_SECONDS,
                    COMPILE_BUDGET_SECONDS + (long) Math.ceil(testCases.size() * (caseTimeoutSeconds + 0.5)) + 10);

            List<String> command = new ArrayList<>(List.of(
                    "docker", "run", "--rm",
                    "--name", containerName,
                    "--label", "clashcode-judge=true",
                    "--network", "none",
                    "--cpus", "1.0",
                    "--memory", (memoryLimitMb + extraMb) + "m",
                    "--memory-swap", (memoryLimitMb + extraMb) + "m",
                    "--pids-limit", "128",
                    "--cap-drop", "ALL",
                    "--security-opt", "no-new-privileges",
                    "--read-only",
                    "--tmpfs", "/tmp:rw,size=64m",
                    "-v", hostDir.toAbsolutePath() + ":/workspace",
                    "-w", "/workspace",
                    "-e", "CC_LANG=" + submission.getLanguage().name(),
                    "-e", "CC_SRC=" + filename,
                    "-e", "CC_JAVA_CLASS=" + javaClassName,
                    "-e", "CC_TIMEOUT_S=" + String.format(Locale.ROOT, "%.3f", caseTimeoutSeconds),
                    "-e", "CC_MEM_MB=" + memoryLimitMb,
                    "-e", "CC_STOP_ON_ERROR=" + (stopOnError ? "1" : "0"),
                    resolveImage(submission.getLanguage()),
                    "cc-judge"
            ));

            Process process = new ProcessBuilder(command).redirectErrorStream(true).start();
            CompletableFuture<String> dockerLog = CompletableFuture.supplyAsync(() -> readStreamWithCap(process.getInputStream()));
            boolean finished = process.waitFor(containerBudgetSeconds, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                killContainer(containerName);
                log.warn("Judge container {} exceeded its {}s budget", containerName, containerBudgetSeconds);
            }

            // 3. Did the sandbox actually run? (missing image, daemon down, ...)
            if (!Files.exists(outDir.resolve("compile.code"))) {
                String dockerOutput = safeGet(dockerLog);
                log.error("Sandbox did not start for submission {}: {}", submission.getId(), dockerOutput);
                return SandboxResult.builder()
                        .verdict(Verdict.INTERNAL_ERROR)
                        .compilerOutput(trimOutput("The judge sandbox could not start. " + dockerOutput))
                        .runtimeMs(System.currentTimeMillis() - startTime)
                        .build();
            }

            // 4. Compile errors
            if (!"0".equals(readSmall(outDir.resolve("compile.code")))) {
                return SandboxResult.builder()
                        .verdict(Verdict.COMPILE_ERROR)
                        .compilerOutput(trimOutput(readCapped(outDir.resolve("compile.log"))))
                        .passedCount(0)
                        .totalCount(testCases.size())
                        .build();
            }

            // 5. Evaluate every case the sandbox ran
            return evaluate(submission.getMode(), testCases, outDir, timeLimitMs, memoryLimitMb);

        } catch (Exception e) {
            log.error("Internal sandbox error while judging submission {}", submission.getId(), e);
            return SandboxResult.builder()
                    .verdict(Verdict.INTERNAL_ERROR)
                    .compilerOutput(trimOutput(e.getMessage()))
                    .runtimeMs(System.currentTimeMillis() - startTime)
                    .build();
        } finally {
            if (hostDir != null) {
                deleteHostDirectory(hostDir);
            }
        }
    }

    /** Turns the files written by cc-judge into a verdict, runtime, memory and sample results. */
    SandboxResult evaluate(SubmissionMode mode, List<TestCase> testCases, Path outDir,
                           int timeLimitMs, int memoryLimitMb) {
        long maxRuntime = 0;
        long maxMemory = 0;
        int passed = 0;
        Verdict firstFailure = null;
        Integer failedCaseIndex = null;
        String failureDetail = null;
        List<SampleResult> sampleResults = new ArrayList<>();

        for (int i = 0; i < testCases.size(); i++) {
            TestCase tc = testCases.get(i);
            String name = caseFile(i).replace(".in", "");
            Path codeFile = outDir.resolve(name + ".code");
            if (!Files.exists(codeFile)) {
                break;  // sandbox stopped early (SUBMIT mode after a crash or timeout)
            }

            int exitCode = parseIntSafe(readSmall(codeFile), -1);
            long[] timeMem = parseTimeFile(outDir.resolve(name + ".time"));
            long runtimeMs = timeMem[0];
            long memoryKb = timeMem[1];
            String stdout = readCapped(outDir.resolve(name + ".out"));
            String stderr = readCapped(outDir.resolve(name + ".err"));

            maxRuntime = Math.max(maxRuntime, runtimeMs);
            maxMemory = Math.max(maxMemory, memoryKb);

            Verdict caseVerdict;
            boolean timedOut = runtimeMs >= timeLimitMs || exitCode == 124;
            if (exitCode == 0) {
                if (memoryKb > (long) memoryLimitMb * 1024) {
                    caseVerdict = Verdict.MEMORY_LIMIT_EXCEEDED;
                } else if (runtimeMs > timeLimitMs) {
                    caseVerdict = Verdict.TIME_LIMIT_EXCEEDED;
                } else if (OutputComparator.compare(stdout, tc.getExpectedOutput())) {
                    caseVerdict = Verdict.ACCEPTED;
                } else {
                    caseVerdict = Verdict.WRONG_ANSWER;
                }
            } else if (exitCode == 137 || exitCode == 124) {
                // SIGKILL: either our timeout or the kernel OOM killer
                caseVerdict = timedOut ? Verdict.TIME_LIMIT_EXCEEDED : Verdict.MEMORY_LIMIT_EXCEEDED;
            } else if (exitCode == 153 || stderr.contains("File size limit exceeded")) {
                caseVerdict = Verdict.RUNTIME_ERROR;
                stderr = "Output limit exceeded (printed more than ~1 MB).";
            } else {
                caseVerdict = Verdict.RUNTIME_ERROR;
            }

            boolean casePassed = caseVerdict == Verdict.ACCEPTED;
            if (casePassed) {
                passed++;
            } else if (firstFailure == null) {
                firstFailure = caseVerdict;
                failedCaseIndex = i + 1;
                if (caseVerdict == Verdict.RUNTIME_ERROR) {
                    failureDetail = stderr;
                }
            }

            if (mode == SubmissionMode.RUN) {
                sampleResults.add(SampleResult.builder()
                        .orderIndex(i + 1)
                        .input(tc.getInput())
                        .expectedOutput(tc.getExpectedOutput())
                        .actualOutput(caseVerdict == Verdict.RUNTIME_ERROR && stdout.isBlank() ? stderr : stdout)
                        .passed(casePassed)
                        .verdict(caseVerdict.name())
                        .runtimeMs(runtimeMs)
                        .memoryKb(memoryKb)
                        .build());
            } else if (!casePassed) {
                break;  // SUBMIT: stop at the first failing hidden test
            }
        }

        Verdict verdict = firstFailure == null ? Verdict.ACCEPTED : firstFailure;
        return SandboxResult.builder()
                .verdict(verdict)
                .runtimeMs(maxRuntime)
                .memoryKb(maxMemory)
                .failedCaseIndex(failedCaseIndex)
                .compilerOutput(failureDetail == null || failureDetail.isBlank() ? null : trimOutput(failureDetail))
                .passedCount(passed)
                .totalCount(testCases.size())
                .sampleResults(sampleResults)
                .build();
    }

    /** cc-judge writes "<elapsed seconds> <max RSS KB>" as the last line (GNU time may add a status line first). */
    static long[] parseTimeFile(Path file) {
        String content = readSmall(file);
        if (content.isBlank()) {
            return new long[]{0, 0};
        }
        String[] lines = content.strip().split("\\r?\\n");
        String[] parts = lines[lines.length - 1].trim().split("\\s+");
        try {
            long ms = Math.round(Double.parseDouble(parts[0]) * 1000);
            long kb = parts.length > 1 ? Long.parseLong(parts[1]) : 0;
            return new long[]{ms, kb};
        } catch (NumberFormatException e) {
            return new long[]{0, 0};
        }
    }

    private static String caseFile(int index) {
        return String.format(Locale.ROOT, "%03d.in", index + 1);
    }

    private static void makeWorldWritable(Path... dirs) {
        for (Path dir : dirs) {
            try {
                Files.setPosixFilePermissions(dir, PosixFilePermissions.fromString("rwxrwxrwx"));
            } catch (UnsupportedOperationException | IOException ignored) {
                // Non-POSIX file systems (local Windows dev): Docker Desktop handles permissions there.
            }
        }
    }

    private void killContainer(String name) {
        try {
            Process kill = new ProcessBuilder("docker", "rm", "-f", name).redirectErrorStream(true).start();
            kill.waitFor(10, TimeUnit.SECONDS);
        } catch (Exception e) {
            log.warn("Could not remove judge container {}", name, e);
        }
    }

    private String prepareSourceCode(ProgrammingLanguage language, String sourceCode) {
        if (sourceCode == null) {
            return "";
        }
        if (language == ProgrammingLanguage.JAVA && sourceCode.contains("class Main")) {
            // With a Main wrapper, make other classes non-public so they compile in Main.java
            return sourceCode.replaceAll("public\\s+class\\s+(?!Main\\b)", "class ");
        }
        return sourceCode;
    }

    private String resolveFilename(ProgrammingLanguage language, String sourceCode) {
        return switch (language) {
            case JAVA -> resolveJavaClassName(sourceCode) + ".java";
            case PYTHON -> "solution.py";
            case CPP -> "main.cpp";
            case JAVASCRIPT -> "solution.js";
        };
    }

    private String resolveJavaClassName(String sourceCode) {
        if (sourceCode != null) {
            if (sourceCode.contains("class Main")) {
                return "Main";
            }
            Matcher publicMatcher = JAVA_PUBLIC_CLASS.matcher(sourceCode);
            if (publicMatcher.find()) {
                return publicMatcher.group(1);
            }
            Matcher anyMatcher = JAVA_ANY_CLASS.matcher(sourceCode);
            if (anyMatcher.find()) {
                return anyMatcher.group(1);
            }
        }
        return "Main";
    }

    private String resolveImage(ProgrammingLanguage language) {
        return switch (language) {
            case JAVA -> javaImage;
            case PYTHON -> pythonImage;
            case CPP -> cppImage;
            case JAVASCRIPT -> jsImage;
        };
    }

    private static String safeGet(CompletableFuture<String> future) {
        try {
            return future.get(2, TimeUnit.SECONDS);
        } catch (Exception e) {
            return "";
        }
    }

    private static String readSmall(Path file) {
        try {
            return Files.exists(file) ? Files.readString(file, StandardCharsets.UTF_8).trim() : "";
        } catch (IOException e) {
            return "";
        }
    }

    private static String readCapped(Path file) {
        if (!Files.exists(file)) {
            return "";
        }
        try (InputStream in = Files.newInputStream(file)) {
            return readStreamWithCap(in);
        } catch (IOException e) {
            return "";
        }
    }

    private static String readStreamWithCap(InputStream is) {
        try (ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] data = new byte[4096];
            int nRead;
            int total = 0;
            while ((nRead = is.read(data, 0, data.length)) != -1) {
                int room = MAX_OUTPUT_BYTES - total;
                if (room > 0) {
                    buffer.write(data, 0, Math.min(nRead, room));
                }
                total += nRead;  // keep draining so the producer never blocks
            }
            return buffer.toString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private String trimOutput(String s) {
        if (s == null) {
            return "";
        }
        String trimmed = s.trim();
        if (trimmed.length() > 4000) {
            return trimmed.substring(0, 4000) + "\n...[output truncated]";
        }
        return trimmed;
    }

    private void deleteHostDirectory(Path dir) {
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
        } catch (Exception e) {
            log.warn("Failed to delete temp host directory: {}", dir, e);
        }
    }
}
