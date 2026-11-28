package com.codearena.judge.sandbox;

import com.codearena.judge.domain.SubmissionMode;
import com.codearena.judge.domain.Verdict;
import com.codearena.problem.domain.TestCase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies how the files written by docker/cc-judge.sh are turned into verdicts,
 * runtime and memory — without needing Docker.
 */
class DockerSandboxEvaluateTest {

    private final DockerSandboxRunner runner = new DockerSandboxRunner();

    @TempDir
    Path out;

    private static TestCase tc(String in, String expected) {
        return TestCase.builder().input(in).expectedOutput(expected).isSample(true).build();
    }

    private void writeCase(int n, int exitCode, String time, String stdout, String stderr) throws IOException {
        String name = String.format("%03d", n);
        Files.writeString(out.resolve(name + ".code"), String.valueOf(exitCode));
        Files.writeString(out.resolve(name + ".time"), time);
        Files.writeString(out.resolve(name + ".out"), stdout);
        Files.writeString(out.resolve(name + ".err"), stderr);
    }

    @Test
    @DisplayName("All cases pass: ACCEPTED, runtime = slowest case, memory = peak case")
    void acceptedUsesSlowestRuntimeAndPeakMemory() throws IOException {
        writeCase(1, 0, "0.03 9120", "3\n", "");
        writeCase(2, 0, "0.11 14336", "7\n", "");

        SandboxResult r = runner.evaluate(SubmissionMode.RUN, List.of(tc("1 2", "3"), tc("3 4", "7")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.ACCEPTED);
        assertThat(r.getRuntimeMs()).isEqualTo(110);
        assertThat(r.getMemoryKb()).isEqualTo(14336);
        assertThat(r.getPassedCount()).isEqualTo(2);
        assertThat(r.getSampleResults()).hasSize(2);
        assertThat(r.getSampleResults().get(1).getMemoryKb()).isEqualTo(14336);
    }

    @Test
    @DisplayName("Wrong output: WRONG_ANSWER with failing case index; RUN keeps all samples")
    void wrongAnswer() throws IOException {
        writeCase(1, 0, "0.02 8000", "3\n", "");
        writeCase(2, 0, "0.02 8000", "8\n", "");

        SandboxResult r = runner.evaluate(SubmissionMode.RUN, List.of(tc("1 2", "3"), tc("3 4", "7")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.WRONG_ANSWER);
        assertThat(r.getFailedCaseIndex()).isEqualTo(2);
        assertThat(r.getPassedCount()).isEqualTo(1);
        assertThat(r.getSampleResults()).extracting(SampleResult::isPassed).containsExactly(true, false);
    }

    @Test
    @DisplayName("Killed after the time limit: TIME_LIMIT_EXCEEDED (GNU time status line is ignored)")
    void timeLimit() throws IOException {
        writeCase(1, 137, "Command exited with non-zero status 137\n2.20 5000", "", "");

        SandboxResult r = runner.evaluate(SubmissionMode.SUBMIT, List.of(tc("x", "y")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.TIME_LIMIT_EXCEEDED);
        assertThat(r.getRuntimeMs()).isEqualTo(2200);
    }

    @Test
    @DisplayName("Killed quickly (OOM): MEMORY_LIMIT_EXCEEDED")
    void memoryLimitKill() throws IOException {
        writeCase(1, 137, "Command terminated by signal 9\n0.40 262000", "", "");

        SandboxResult r = runner.evaluate(SubmissionMode.SUBMIT, List.of(tc("x", "y")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.MEMORY_LIMIT_EXCEEDED);
    }

    @Test
    @DisplayName("Finished but used more memory than allowed: MEMORY_LIMIT_EXCEEDED")
    void memoryLimitMeasured() throws IOException {
        writeCase(1, 0, "0.10 300000", "y\n", "");

        SandboxResult r = runner.evaluate(SubmissionMode.SUBMIT, List.of(tc("x", "y")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.MEMORY_LIMIT_EXCEEDED);
    }

    @Test
    @DisplayName("Non-zero exit: RUNTIME_ERROR with stderr; SUBMIT stops at first failure")
    void runtimeErrorStopsSubmit() throws IOException {
        writeCase(1, 1, "0.05 7000", "", "Traceback: ZeroDivisionError");
        writeCase(2, 0, "0.05 7000", "y\n", "");

        SandboxResult r = runner.evaluate(SubmissionMode.SUBMIT, List.of(tc("x", "y"), tc("x", "y")), out, 2000, 256);

        assertThat(r.getVerdict()).isEqualTo(Verdict.RUNTIME_ERROR);
        assertThat(r.getFailedCaseIndex()).isEqualTo(1);
        assertThat(r.getCompilerOutput()).contains("ZeroDivisionError");
        assertThat(r.getSampleResults()).isEmpty();  // hidden tests are never echoed back
    }

    @Test
    @DisplayName("Sandbox stopped early: unjudged cases are not counted as passed")
    void stoppedEarly() throws IOException {
        writeCase(1, 0, "0.01 6000", "y\n", "");

        SandboxResult r = runner.evaluate(SubmissionMode.SUBMIT, List.of(tc("x", "y"), tc("x", "y")), out, 2000, 256);

        assertThat(r.getPassedCount()).isEqualTo(1);
        assertThat(r.getTotalCount()).isEqualTo(2);
    }
}
