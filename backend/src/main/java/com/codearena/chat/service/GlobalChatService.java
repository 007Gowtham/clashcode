package com.codearena.chat.service;

import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.chat.domain.ChatMessage;
import com.codearena.chat.dto.ChatMessageDto;
import com.codearena.chat.dto.OnlinePlayerDto;
import com.codearena.chat.repository.ChatMessageRepository;
import com.codearena.profile.domain.UserProfile;
import com.codearena.profile.service.ProfileService;
import com.codearena.room.domain.MemberStatus;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.ws.PresenceService;
import org.springframework.security.access.AccessDeniedException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Global lobby chat: stores messages, enforces length and a per-user send rate,
 * and broadcasts each accepted message to {@code /topic/chat.global}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GlobalChatService {

    public static final String TOPIC = "/topic/chat.global";
    public static final int MAX_LENGTH = 500;
    static final long MIN_INTERVAL_MS = 800;
    private static final int MAX_HISTORY = 100;

    private final ChatMessageRepository chatMessageRepository;
    private final UserRepository userRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final PresenceService presenceService;
    private final RoomMemberRepository roomMemberRepository;
    private final ProfileService profileService;

    private final Map<UUID, Long> lastSentAt = new ConcurrentHashMap<>();

    /** Players with the app open right now, sorted by name (max 200). */
    @Transactional(readOnly = true)
    public List<OnlinePlayerDto> onlinePlayers() {
        Set<UUID> ids = presenceService.onlineUserIds();
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<UUID, UserProfile> profiles = profileService.profilesFor(ids);
        return userRepository.findAllById(ids).stream()
                .map(u -> {
                    UserProfile p = profiles.get(u.getId());
                    return new OnlinePlayerDto(u.getId(), u.getUsername(), u.getRole().name(),
                            ProfileService.displayName(u.getUsername(), p), ProfileService.avatarKey(p));
                })
                .sorted(Comparator.comparing(OnlinePlayerDto::displayName, String.CASE_INSENSITIVE_ORDER))
                .limit(200)
                .toList();
    }

    /** Most recent global messages, oldest first (ready to render top-to-bottom). */
    @Transactional(readOnly = true)
    public List<ChatMessageDto> recent(int limit) {
        return oldestFirst(chatMessageRepository.findAllByRoomIdIsNullOrderByCreatedAtDesc(page(limit)));
    }

    /**
     * Most recent messages of a room's lobby chat, oldest first.
     *
     * @throws AccessDeniedException when the user is not an active member of the room
     */
    @Transactional(readOnly = true)
    public List<ChatMessageDto> recentInRoom(UUID roomId, UUID userId, int limit) {
        requireMember(roomId, userId);
        return oldestFirst(chatMessageRepository.findAllByRoomIdOrderByCreatedAtDesc(roomId, page(limit)));
    }

    /** Validate, store and broadcast a global message. Empty when rejected (blank, too fast, unknown user). */
    @Transactional
    public Optional<ChatMessageDto> send(UUID userId, String rawContent) {
        return store(null, userId, rawContent, TOPIC);
    }

    /**
     * Validate, store and broadcast a message to a room's lobby chat ({@code /topic/room.{id}.chat}).
     * Only active members may post; others get an empty result.
     */
    @Transactional
    public Optional<ChatMessageDto> sendToRoom(UUID roomId, UUID userId, String rawContent) {
        if (roomId == null || userId == null || !isMember(roomId, userId)) {
            return Optional.empty();
        }
        return store(roomId, userId, rawContent, roomTopic(roomId));
    }

    public static String roomTopic(UUID roomId) {
        return "/topic/room." + roomId + ".chat";
    }

    private boolean isMember(UUID roomId, UUID userId) {
        return roomMemberRepository.existsByRoomIdAndUserIdAndStatus(roomId, userId, MemberStatus.ACTIVE);
    }

    private void requireMember(UUID roomId, UUID userId) {
        if (roomId == null || userId == null || !isMember(roomId, userId)) {
            throw new AccessDeniedException("Only players in this room can read its chat");
        }
    }

    private static PageRequest page(int limit) {
        return PageRequest.of(0, Math.max(1, Math.min(limit, MAX_HISTORY)));
    }

    private List<ChatMessageDto> oldestFirst(List<ChatMessage> newestFirst) {
        Map<UUID, UserProfile> profiles = profileService.profilesFor(newestFirst.stream().map(ChatMessage::getUserId).collect(java.util.stream.Collectors.toSet()));
        List<ChatMessageDto> rows = new ArrayList<>(newestFirst.stream().map(m -> ChatMessageDto.from(m, profiles.get(m.getUserId()))).toList());
        Collections.reverse(rows);
        return rows;
    }

    private Optional<ChatMessageDto> store(UUID roomId, UUID userId, String rawContent, String topic) {
        if (userId == null || rawContent == null) {
            return Optional.empty();
        }
        String content = rawContent.strip();
        if (content.isEmpty()) {
            return Optional.empty();
        }
        if (content.length() > MAX_LENGTH) {
            content = content.substring(0, MAX_LENGTH);
        }

        long now = System.currentTimeMillis();
        Long previous = lastSentAt.get(userId);
        if (previous != null && now - previous < MIN_INTERVAL_MS) {
            log.debug("Global chat: dropped message from {} (rate limit)", userId);
            io.micrometer.core.instrument.Metrics.counter("chat_messages_dropped", "reason", "rate_limit").increment();
            return Optional.empty();
        }

        Optional<User> user = userRepository.findById(userId);
        if (user.isEmpty()) {
            return Optional.empty();
        }
        lastSentAt.put(userId, now);

        ChatMessage saved = chatMessageRepository.save(ChatMessage.builder()
                .roomId(roomId)
                .userId(userId)
                .username(user.get().getUsername())
                .role(user.get().getRole().name())
                .content(content)
                .createdAt(Instant.now())
                .build());

        ChatMessageDto dto = ChatMessageDto.from(saved, profileService.profilesFor(List.of(userId)).get(userId));
        messagingTemplate.convertAndSend(topic, dto);
        io.micrometer.core.instrument.Metrics.counter("chat_messages", "scope", roomId == null ? "global" : "room").increment();
        return Optional.of(dto);
    }
}
