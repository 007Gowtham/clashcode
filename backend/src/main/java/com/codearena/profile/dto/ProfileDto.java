package com.codearena.profile.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Public profile. {@code displayName} is the nickname when set, otherwise the username.
 * {@code nicknameChangeableAt} is null when the nickname can be changed right now.
 */
public record ProfileDto(
        UUID userId,
        String username,
        String nickname,
        String displayName,
        String avatarKey,
        Instant nicknameChangeableAt,
        boolean complete) {
}
