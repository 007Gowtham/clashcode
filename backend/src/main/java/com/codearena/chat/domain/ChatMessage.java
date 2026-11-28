package com.codearena.chat.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * One chat message: global dashboard chat when roomId is null, otherwise a room lobby chat.
 * Username and role are stored as a snapshot so history renders without extra lookups.
 */
@Entity
@Table(name = "global_chat_messages", indexes = {
        @Index(name = "idx_global_chat_created_at", columnList = "created_at"),
        @Index(name = "idx_chat_room_created_at", columnList = "room_id, created_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    /** Null for the global chat; the room id for a room's lobby chat. */
    @Column(name = "room_id")
    private UUID roomId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "username", nullable = false, length = 50)
    private String username;

    @Column(name = "role", nullable = false, length = 20)
    private String role;

    @Column(name = "content", nullable = false, length = 500)
    private String content;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
