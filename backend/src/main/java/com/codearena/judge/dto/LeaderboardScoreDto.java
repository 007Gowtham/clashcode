package com.codearena.judge.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * One row of a room leaderboard. In SOLO rooms a row is a player; in TEAM rooms a row is a
 * squad (teamId/teamName/members set, score = best score per problem across the squad).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class LeaderboardScoreDto {
    private int rank;
    private UUID userId;
    private String username;
    private UUID teamId;
    private String teamName;
    private List<String> members;
    private int score;
    private int solvedCount;
    /** SUBMIT attempts made (all verdicts). */
    private int attempts;
    /** Minutes from contest start to the last accepted solve (tie-breaker: lower is better). */
    private Long penaltyMinutes;
    private Instant lastAcceptedAt;
}
