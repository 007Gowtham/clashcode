package com.codearena.profile;

import com.codearena.auth.entity.Role;
import com.codearena.auth.entity.User;
import com.codearena.auth.repository.UserRepository;
import com.codearena.profile.domain.UserProfile;
import com.codearena.profile.dto.ProfileDto;
import com.codearena.profile.dto.UpdateProfileRequest;
import com.codearena.profile.repository.UserProfileRepository;
import com.codearena.profile.service.ProfileService;
import com.codearena.profile.service.ProfileValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ProfileServiceTest {

    private UserProfileRepository profiles;
    private UserRepository users;
    private ProfileService service;
    private final UUID userId = UUID.randomUUID();
    private UserProfile stored;

    @BeforeEach
    void setUp() {
        profiles = mock(UserProfileRepository.class);
        users = mock(UserRepository.class);
        service = new ProfileService(profiles, users);
        when(users.findById(userId)).thenReturn(Optional.of(
                User.builder().id(userId).username("gobinath").email("g@example.com").passwordHash("x").role(Role.ROLE_USER).build()));
        when(profiles.findById(userId)).thenAnswer(inv -> Optional.ofNullable(stored));
        when(profiles.save(any(UserProfile.class))).thenAnswer(inv -> stored = inv.getArgument(0));
    }

    @Test
    void newAccountHasNoProfileAndShowsUsername() {
        ProfileDto p = service.get(userId);
        assertThat(p.complete()).isFalse();
        assertThat(p.displayName()).isEqualTo("gobinath");
        assertThat(p.avatarKey()).isNull();
    }

    @Test
    void firstChoiceOfAvatarAndNicknameIsSaved() {
        ProfileDto p = service.update(userId, new UpdateProfileRequest("  Code   Ninja ", "blaze"));
        assertThat(p.nickname()).isEqualTo("Code Ninja");
        assertThat(p.displayName()).isEqualTo("Code Ninja");
        assertThat(p.avatarKey()).isEqualTo("blaze");
        assertThat(p.complete()).isTrue();
        assertThat(p.nicknameChangeableAt()).isNull(); // first choice starts no cooldown
    }

    @Test
    void rejectsUnknownAvatarAndBadNicknames() {
        assertThatThrownBy(() -> service.update(userId, new UpdateProfileRequest(null, "not-an-avatar")))
                .isInstanceOf(ProfileValidationException.class);
        assertThatThrownBy(() -> service.update(userId, new UpdateProfileRequest("ab", null)))
                .isInstanceOf(ProfileValidationException.class);
        assertThatThrownBy(() -> service.update(userId, new UpdateProfileRequest("<script>", null)))
                .isInstanceOf(ProfileValidationException.class);
        assertThatThrownBy(() -> service.update(userId, new UpdateProfileRequest("x".repeat(21), null)))
                .isInstanceOf(ProfileValidationException.class);
    }

    @Test
    void secondNicknameChangeHitsThe30DayCooldown() {
        service.update(userId, new UpdateProfileRequest("FirstName", "shade"));
        ProfileDto changed = service.update(userId, new UpdateProfileRequest("SecondName", null));
        assertThat(changed.nickname()).isEqualTo("SecondName");
        assertThat(changed.nicknameChangeableAt()).isAfter(Instant.now().plus(Duration.ofDays(29)));

        assertThatThrownBy(() -> service.update(userId, new UpdateProfileRequest("ThirdName", null)))
                .isInstanceOf(ProfileValidationException.class)
                .hasMessageContaining("again after");
    }

    @Test
    void avatarCanAlwaysBeChangedAndSameNicknameIsNotAChange() {
        service.update(userId, new UpdateProfileRequest("Steady", "violet"));
        service.update(userId, new UpdateProfileRequest("Steady", "frost"));
        ProfileDto p = service.update(userId, new UpdateProfileRequest("Steady", "nova"));
        assertThat(p.avatarKey()).isEqualTo("nova");
        assertThat(p.nicknameChangeableAt()).isNull();
    }

    @Test
    void displayNameFallsBackToUsername() {
        assertThat(ProfileService.displayName("raw_user", null)).isEqualTo("raw_user");
        assertThat(ProfileService.displayName("raw_user", UserProfile.builder().nickname("Nick").build())).isEqualTo("Nick");
    }
}
