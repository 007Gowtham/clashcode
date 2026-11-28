package com.codearena.judge.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * A fun end-of-contest award, e.g. "First Blood" or "Speed Demon".
 * The frontend maps {@code key} to a sticker.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class AwardDto {
    private String key;
    private String title;
    private String description;
    private UUID userId;
    private String username;
    /** Human-readable value, e.g. "3 min", "12 ms", "4.2 MB", "9 tries". */
    private String value;
}
