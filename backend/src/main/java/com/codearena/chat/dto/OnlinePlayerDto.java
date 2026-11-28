package com.codearena.chat.dto;

import java.util.UUID;

/** A signed-in player who currently has the app open (an active WebSocket session). */
public record OnlinePlayerDto(UUID userId, String username, String role, String displayName, String avatarKey) {
}
