package com.codearena.profile.dto;

/** Both fields optional: send only what changes. */
public record UpdateProfileRequest(String nickname, String avatarKey) {
}
