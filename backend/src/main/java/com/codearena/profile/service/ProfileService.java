package com.codearena.profile.service;

import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.profile.domain.UserProfile;
import com.codearena.profile.dto.ProfileDto;
import com.codearena.profile.dto.UpdateProfileRequest;
import com.codearena.profile.repository.UserProfileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Player profiles: a nickname (shown to everyone instead of the fixed username) and one of the
 * built-in gaming avatars. The first nickname choice is free; later changes have a 30-day cooldown.
 */
@Service
@RequiredArgsConstructor
public class ProfileService {

    /** Built-in avatar set (must match the frontend's GameAvatar keys). */
    public static final List<String> AVATARS = List.of(
            "blaze", "shade", "violet", "frost", "striker", "nova");

    public static final Duration NICKNAME_COOLDOWN = Duration.ofDays(30);
    private static final Pattern NICKNAME = Pattern.compile("^[A-Za-z0-9 _.\\-]{3,20}$");
    private static final Set<String> AVATAR_SET = Set.copyOf(AVATARS);

    private final UserProfileRepository profileRepository;
    private final UserRepository userRepository;

    @Transactional(readOnly = true)
    public ProfileDto get(UUID userId) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ProfileValidationException("User not found"));
        return toDto(user.getId(), user.getUsername(), profileRepository.findById(userId).orElse(null));
    }

    /** Nickname/avatar for many users at once (missing profiles are simply absent from the map). */
    @Transactional(readOnly = true)
    public Map<UUID, UserProfile> profilesFor(Collection<UUID> userIds) {
        Map<UUID, UserProfile> out = new HashMap<>();
        if (userIds == null || userIds.isEmpty()) return out;
        profileRepository.findAllById(userIds).forEach(p -> out.put(p.getUserId(), p));
        return out;
    }

    /** Display name for one user: nickname if set, else the username. */
    public static String displayName(String username, UserProfile profile) {
        return profile != null && profile.getNickname() != null && !profile.getNickname().isBlank()
                ? profile.getNickname()
                : username;
    }

    public static String avatarKey(UserProfile profile) {
        return profile != null ? profile.getAvatarKey() : null;
    }

    @Transactional
    public ProfileDto update(UUID userId, UpdateProfileRequest request) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ProfileValidationException("User not found"));
        UserProfile profile = profileRepository.findById(userId)
                .orElseGet(() -> UserProfile.builder().userId(userId).build());
        Instant now = Instant.now();

        if (request.avatarKey() != null) {
            String key = request.avatarKey().trim();
            if (!AVATAR_SET.contains(key)) {
                throw new ProfileValidationException("Please pick one of the available avatars.");
            }
            profile.setAvatarKey(key);
        }

        if (request.nickname() != null) {
            String nickname = request.nickname().trim().replaceAll("\\s+", " ");
            if (!NICKNAME.matcher(nickname).matches()) {
                throw new ProfileValidationException(
                        "Nickname must be 3–20 characters: letters, numbers, spaces, dot, dash or underscore.");
            }
            boolean changing = profile.getNickname() != null && !profile.getNickname().equals(nickname);
            if (changing) {
                Optional<Instant> next = nextNicknameChange(profile);
                if (next.isPresent() && now.isBefore(next.get())) {
                    throw new ProfileValidationException("You can change your nickname again after " + next.get() + ".");
                }
                profile.setNicknameChangedAt(now);
            }
            profile.setNickname(nickname);
        }

        profile.setUpdatedAt(now);
        return toDto(user.getId(), user.getUsername(), profileRepository.save(profile));
    }

    private static Optional<Instant> nextNicknameChange(UserProfile profile) {
        return Optional.ofNullable(profile.getNicknameChangedAt()).map(t -> t.plus(NICKNAME_COOLDOWN));
    }

    private static ProfileDto toDto(UUID userId, String username, UserProfile profile) {
        Instant changeableAt = profile == null ? null
                : nextNicknameChange(profile).filter(t -> Instant.now().isBefore(t)).orElse(null);
        boolean complete = profile != null && profile.getNickname() != null && profile.getAvatarKey() != null;
        return new ProfileDto(userId, username,
                profile != null ? profile.getNickname() : null,
                displayName(username, profile),
                avatarKey(profile),
                changeableAt,
                complete);
    }
}
