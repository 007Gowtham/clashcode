package com.codearena.auth.dto;

import com.codearena.auth.entity.Role;
import com.codearena.auth.entity.User;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserResponse {

    private UUID id;
    private String username;
    private String email;
    private Role role;
    private Instant createdAt;
    private boolean emailVerified;

    // Public profile (see com.codearena.profile)
    private String nickname;
    private String displayName;
    private String avatarKey;
    private Instant nicknameChangeableAt;
    private boolean profileComplete;

    public static UserResponse fromEntity(User user) {
        return UserResponse.builder()
                .id(user.getId())
                .username(user.getUsername())
                .email(user.getEmail())
                .role(user.getRole())
                .createdAt(user.getCreatedAt())
                .emailVerified(user.isEmailVerified())
                .displayName(user.getUsername())
                .build();
    }
}

