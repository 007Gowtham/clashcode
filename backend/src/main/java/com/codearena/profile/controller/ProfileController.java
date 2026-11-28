package com.codearena.profile.controller;

import com.codearena.auth.security.UserPrincipal;
import com.codearena.profile.dto.ProfileDto;
import com.codearena.profile.dto.UpdateProfileRequest;
import com.codearena.profile.service.ProfileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * {@code GET /api/profile/me}, {@code PUT /api/profile/me} (nickname + avatar),
 * {@code GET /api/profile/avatars} (the built-in avatar keys).
 */
@RestController
@RequestMapping("/api/profile")
@RequiredArgsConstructor
public class ProfileController {

    private final ProfileService profileService;

    @GetMapping("/me")
    public ResponseEntity<ProfileDto> me(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(profileService.get(principal.getId()));
    }

    @PutMapping("/me")
    public ResponseEntity<ProfileDto> update(@AuthenticationPrincipal UserPrincipal principal,
                                             @RequestBody UpdateProfileRequest request) {
        return ResponseEntity.ok(profileService.update(principal.getId(), request));
    }

    @GetMapping("/avatars")
    public ResponseEntity<List<String>> avatars() {
        return ResponseEntity.ok(ProfileService.AVATARS);
    }

}
