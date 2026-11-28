package com.codearena.chat;

import com.codearena.auth.entity.Role;
import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.chat.domain.ChatMessage;
import com.codearena.chat.dto.ChatMessageDto;
import com.codearena.chat.repository.ChatMessageRepository;
import com.codearena.chat.dto.OnlinePlayerDto;
import com.codearena.chat.service.GlobalChatService;
import com.codearena.profile.service.ProfileService;
import com.codearena.room.domain.MemberStatus;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.ws.PresenceService;
import org.springframework.security.access.AccessDeniedException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class GlobalChatServiceTest {

    private ChatMessageRepository repo;
    private UserRepository users;
    private SimpMessagingTemplate messaging;
    private PresenceService presence;
    private RoomMemberRepository members;
    private ProfileService profiles;
    private GlobalChatService service;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        repo = mock(ChatMessageRepository.class);
        users = mock(UserRepository.class);
        messaging = mock(SimpMessagingTemplate.class);
        presence = mock(PresenceService.class);
        members = mock(RoomMemberRepository.class);
        profiles = mock(ProfileService.class);
        when(profiles.profilesFor(any())).thenReturn(java.util.Map.of());
        service = new GlobalChatService(repo, users, messaging, presence, members, profiles);

        User user = User.builder().id(userId).username("gobinath").email("g@example.com").passwordHash("x").role(Role.ROLE_USER).build();
        when(users.findById(userId)).thenReturn(Optional.of(user));
        when(repo.save(any(ChatMessage.class))).thenAnswer(inv -> {
            ChatMessage m = inv.getArgument(0);
            m.setId(UUID.randomUUID());
            return m;
        });
    }

    @Test
    void storesTrimsAndBroadcasts() {
        Optional<ChatMessageDto> sent = service.send(userId, "  hello clashers  ");

        assertThat(sent).isPresent();
        assertThat(sent.get().content()).isEqualTo("hello clashers");
        assertThat(sent.get().username()).isEqualTo("gobinath");
        assertThat(sent.get().role()).isEqualTo("ROLE_USER");
        verify(messaging).convertAndSend(eq(GlobalChatService.TOPIC), any(ChatMessageDto.class));
    }

    @Test
    void rejectsBlankMessages() {
        assertThat(service.send(userId, "   ")).isEmpty();
        assertThat(service.send(userId, null)).isEmpty();
        verify(repo, never()).save(any());
    }

    @Test
    void truncatesLongMessages() {
        String longText = "x".repeat(GlobalChatService.MAX_LENGTH + 50);
        assertThat(service.send(userId, longText)).get()
                .extracting(ChatMessageDto::content)
                .satisfies(c -> assertThat(c).hasSize(GlobalChatService.MAX_LENGTH));
    }

    @Test
    void rateLimitsRapidMessagesFromSameUser() {
        assertThat(service.send(userId, "first")).isPresent();
        assertThat(service.send(userId, "second, too fast")).isEmpty();
        verify(repo, times(1)).save(any());
    }

    @Test
    void ignoresUnknownUsers() {
        UUID stranger = UUID.randomUUID();
        when(users.findById(stranger)).thenReturn(Optional.empty());
        assertThat(service.send(stranger, "hi")).isEmpty();
        verify(messaging, never()).convertAndSend(anyString(), any(Object.class));
    }

    @Test
    void recentReturnsOldestFirst() {
        ChatMessage older = ChatMessage.builder().id(UUID.randomUUID()).userId(userId).username("a").role("ROLE_USER")
                .content("older").createdAt(Instant.parse("2026-11-26T10:00:00Z")).build();
        ChatMessage newer = ChatMessage.builder().id(UUID.randomUUID()).userId(userId).username("a").role("ROLE_USER")
                .content("newer").createdAt(Instant.parse("2026-11-26T10:05:00Z")).build();
        when(repo.findAllByRoomIdIsNullOrderByCreatedAtDesc(any(Pageable.class))).thenReturn(List.of(newer, older));

        assertThat(service.recent(50)).extracting(ChatMessageDto::content).containsExactly("older", "newer");
    }

    @Test
    void onlinePlayersListsConnectedUsersByName() {
        UUID other = UUID.randomUUID();
        User zed = User.builder().id(other).username("zed").email("z@example.com").passwordHash("x").role(Role.ROLE_ADMIN).build();
        User gob = User.builder().id(userId).username("gobinath").email("g@example.com").passwordHash("x").role(Role.ROLE_USER).build();
        when(presence.onlineUserIds()).thenReturn(Set.of(userId, other));
        when(users.findAllById(any())).thenReturn(List.of(zed, gob));

        assertThat(service.onlinePlayers()).extracting(OnlinePlayerDto::username).containsExactly("gobinath", "zed");
        assertThat(service.onlinePlayers()).extracting(OnlinePlayerDto::role).containsExactly("ROLE_USER", "ROLE_ADMIN");
    }

    @Test
    void onlinePlayersEmptyWhenNobodyConnected() {
        when(presence.onlineUserIds()).thenReturn(Set.of());
        assertThat(service.onlinePlayers()).isEmpty();
        verify(users, never()).findAllById(any());
    }

    @Test
    void roomMessagesGoToTheRoomTopicForMembers() {
        UUID roomId = UUID.randomUUID();
        when(members.existsByRoomIdAndUserIdAndStatus(roomId, userId, MemberStatus.ACTIVE)).thenReturn(true);

        assertThat(service.sendToRoom(roomId, userId, "gl hf")).isPresent();
        verify(messaging).convertAndSend(eq("/topic/room." + roomId + ".chat"), any(ChatMessageDto.class));
        verify(repo).save(argThat(m -> roomId.equals(m.getRoomId())));
    }

    @Test
    void nonMembersCannotPostOrReadRoomChat() {
        UUID roomId = UUID.randomUUID();
        when(members.existsByRoomIdAndUserIdAndStatus(roomId, userId, MemberStatus.ACTIVE)).thenReturn(false);

        assertThat(service.sendToRoom(roomId, userId, "let me in")).isEmpty();
        verify(repo, never()).save(any());
        assertThatThrownBy(() -> service.recentInRoom(roomId, userId, 50)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void globalMessagesHaveNoRoom() {
        service.send(userId, "hello");
        verify(repo).save(argThat(m -> m.getRoomId() == null));
    }
}
