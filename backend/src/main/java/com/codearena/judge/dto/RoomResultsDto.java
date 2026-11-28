package com.codearena.judge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.UUID;

/** Final (or live) results of a room contest: standings, fun awards and a few stats. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RoomResultsDto {
    private UUID roomId;
    private String roomName;
    private String mode;
    private String status;
    private List<LeaderboardScoreDto> standings;
    private List<AwardDto> awards;
    private int totalSubmissions;
    private int acceptedSubmissions;
    private int problemCount;
}
