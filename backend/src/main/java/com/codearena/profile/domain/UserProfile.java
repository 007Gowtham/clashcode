package com.codearena.profile.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Public profile of a player (kept apart from the private {@code users} table):
 * the nickname other players see and the chosen built-in avatar.
 */
@Entity
@Table(name = "user_profiles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserProfile {

    @Id
    @Column(name = "user_id", updatable = false, nullable = false)
    private UUID userId;

    @Column(name = "nickname", length = 20)
    private String nickname;

    @Column(name = "avatar_key", length = 30)
    private String avatarKey;

    /** When the nickname was last changed after the first choice (drives the 30-day cooldown). */
    @Column(name = "nickname_changed_at")
    private Instant nicknameChangedAt;

    @Column(name = "updated_at")
    private Instant updatedAt;
}
