package com.codearena.judge.sandbox;

import com.codearena.judge.domain.Verdict;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SandboxResult {

    private Verdict verdict;
    /** Slowest test case wall time, measured inside the sandbox (excludes container start-up). */
    private long runtimeMs;
    /** Highest peak resident memory across test cases (KB). */
    private long memoryKb;
    private String compilerOutput;
    private Integer failedCaseIndex;
    /** Test cases that passed / test cases judged (counts only, never contents). */
    private Integer passedCount;
    private Integer totalCount;

    @Builder.Default
    private List<SampleResult> sampleResults = new ArrayList<>();
}
