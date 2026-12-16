package com.codearena.judge.sandbox;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Per-sample-case outcome shown to the player in RUN mode.
 * Never used for hidden test cases.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SampleResult {
    private int orderIndex;
    private String input;
    private String expectedOutput;
    private String actualOutput;
    private boolean passed;
    /** ACCEPTED, WRONG_ANSWER, TIME_LIMIT_EXCEEDED, ... for this case. */
    private String verdict;
    private long runtimeMs;
    /** Peak resident memory of this case, measured inside the sandbox (KB). */
    private long memoryKb;
}
