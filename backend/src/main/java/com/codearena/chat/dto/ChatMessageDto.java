package com.codearena.chat.dto;

import com.codearena.chat.domain.ChatMessage;
import com.codearena.profile.domain.UserProfile;
import com.codearena.profile.service.ProfileService;

import java.time.Instant;
import java.util.UUID;

public record ChatMessageDto(UUID id, UUID userId, String username, String role, String content, Instant createdAt,
                             String displayName, String avatarKey) {

    /** displayName/avatarKey come from the author's current profile (null profile → username, no avatar). */
    public static ChatMessageDto from(ChatMessage m, UserProfile profile) {
        return new ChatMessageDto(m.getId(), m.getUserId(), m.getUsername(), m.getRole(), m.getContent(), m.getCreatedAt(),
                ProfileService.displayName(m.getUsername(), profile), ProfileService.avatarKey(profile));
    }
}
