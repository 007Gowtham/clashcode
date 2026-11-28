package com.codearena.auth.controller;

import com.codearena.auth.dto.AccountRequests.ChangePasswordRequest;
import com.codearena.auth.dto.AccountRequests.EmailRequest;
import com.codearena.auth.dto.AccountRequests.ResetPasswordRequest;
import com.codearena.auth.dto.AccountRequests.VerifyEmailRequest;
import com.codearena.auth.dto.LoginRequest;
import com.codearena.auth.dto.LoginResult;
import com.codearena.auth.dto.MessageResponse;
import com.codearena.auth.dto.RegisterRequest;
import com.codearena.auth.dto.UserResponse;
import com.codearena.auth.security.CookieService;
import com.codearena.auth.security.UserPrincipal;
import com.codearena.auth.service.AccountService;
import com.codearena.auth.service.AuthRateLimiter;
import com.codearena.auth.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final AccountService accountService;
    private final AuthRateLimiter rateLimiter;
    private final CookieService cookieService;

    @org.springframework.beans.factory.annotation.Value("${app.rate-limit.register-per-hour:10}")
    private int registerPerHour;

    /** Creates an unverified account and emails a 6-digit code. Limited to 10 sign-ups per IP per hour. */
    @PostMapping("/register")
    public ResponseEntity<UserResponse> register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        rateLimiter.hit("register:" + http.getRemoteAddr(), registerPerHour, Duration.ofHours(1),
                "Too many new accounts from this network. Try again later.");
        UserResponse response = authService.register(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/login")
    public ResponseEntity<UserResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        LoginResult result = authService.login(request, http.getRemoteAddr());
        return withSession(result);
    }

    /** Checks the emailed code; on success the user is signed in. */
    @PostMapping("/verify-email")
    public ResponseEntity<UserResponse> verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {
        return withSession(accountService.verifyEmail(request));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<MessageResponse> resendVerification(@Valid @RequestBody EmailRequest request) {
        accountService.resendVerification(request.email());
        return ResponseEntity.ok(new MessageResponse("If that account still needs verifying, a new code is on its way."));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<MessageResponse> forgotPassword(@Valid @RequestBody EmailRequest request) {
        accountService.forgotPassword(request.email());
        return ResponseEntity.ok(new MessageResponse("If an account uses that email, we've sent a reset code."));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<MessageResponse> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        accountService.resetPassword(request);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookieService.createLogoutCookie().toString())
                .body(new MessageResponse("Password updated. Sign in with your new password."));
    }

    /** Signed-in password change; other sessions are signed out and this one gets a fresh cookie. */
    @PostMapping("/change-password")
    public ResponseEntity<MessageResponse> changePassword(@AuthenticationPrincipal UserPrincipal principal,
                                                          @Valid @RequestBody ChangePasswordRequest request) {
        String token = accountService.changePassword(principal.getId(), request);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookieService.createAccessTokenCookie(token).toString())
                .body(new MessageResponse("Password changed. Your other sessions were signed out."));
    }

    @PostMapping("/logout")
    public ResponseEntity<MessageResponse> logout() {
        ResponseCookie cookie = cookieService.createLogoutCookie();

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(new MessageResponse("Logged out successfully"));
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> getCurrentUser(@AuthenticationPrincipal UserPrincipal principal) {
        UserResponse response = authService.getCurrentUser(principal.getId());
        return ResponseEntity.ok(response);
    }

    private ResponseEntity<UserResponse> withSession(LoginResult result) {
        ResponseCookie cookie = cookieService.createAccessTokenCookie(result.getToken());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(result.getUser());
    }
}
