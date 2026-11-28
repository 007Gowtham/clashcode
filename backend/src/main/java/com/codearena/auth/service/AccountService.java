package com.codearena.auth.service;

import com.codearena.auth.dto.AccountRequests.ChangePasswordRequest;
import com.codearena.auth.dto.AccountRequests.ResetPasswordRequest;
import com.codearena.auth.dto.AccountRequests.VerifyEmailRequest;
import com.codearena.auth.dto.LoginResult;
import com.codearena.auth.dto.UserResponse;
import com.codearena.auth.entity.AuthCode;
import com.codearena.auth.entity.User;
import com.codearena.auth.exception.AuthFlowExceptions.InvalidCodeException;
import com.codearena.auth.exception.AuthFlowExceptions.PasswordRuleException;
import com.codearena.auth.exception.PasswordMismatchException;
import com.codearena.auth.exception.ResourceNotFoundException;
import com.codearena.auth.repository.UserRepository;
import com.codearena.auth.security.SessionVersionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

/**
 * Email verification, resending codes, forgot/reset password and change password.
 * Public endpoints never reveal whether an email has an account.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AccountService {

    private static final String NO_CODE = "This code is no longer valid. Request a new one.";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthCodeService codeService;
    private final MailService mailService;
    private final AuthRateLimiter rateLimiter;
    private final AuthService authService;
    private final SessionVersionService sessionVersions;

    /** Checks the emailed code, marks the email verified and signs the user in. */
    @Transactional(noRollbackFor = InvalidCodeException.class)
    public LoginResult verifyEmail(VerifyEmailRequest request) {
        String email = normalize(request.email());
        rateLimiter.hit("verify:" + email, 10, Duration.ofMinutes(15), "Too many tries. Wait a few minutes and request a new code.");
        User user = userRepository.findByEmail(email).orElseThrow(() -> new InvalidCodeException(NO_CODE));
        if (user.isEmailVerified()) {
            throw new InvalidCodeException("This email is already verified. Sign in instead.");
        }
        codeService.consume(user.getId(), AuthCode.Purpose.VERIFY_EMAIL, request.code());
        user.setEmailVerified(true);
        userRepository.save(user);
        log.info("User {} verified their email", user.getId());
        return LoginResult.builder()
                .user(authService.withProfile(UserResponse.fromEntity(user)))
                .token(authService.issueToken(user))
                .build();
    }

    /** Sends a new verification code if the account exists and isn't verified. Limited to 1/minute, 6/hour per email. */
    @Transactional
    public void resendVerification(String rawEmail) {
        String email = normalize(rawEmail);
        rateLimiter.hit("mail:verify:" + email, 1, Duration.ofSeconds(60), "Please wait a minute before asking for another code.");
        rateLimiter.hit("mail:verify-h:" + email, 6, Duration.ofHours(1), "Too many codes requested. Try again later.");
        userRepository.findByEmail(email)
                .filter(u -> !u.isEmailVerified())
                .ifPresent(u -> mailService.sendVerificationCode(u.getEmail(), u.getUsername(),
                        codeService.issue(u.getId(), AuthCode.Purpose.VERIFY_EMAIL)));
    }

    /** Emails a password-reset code if the account exists. Limited to 1/minute, 5/hour per email. */
    @Transactional
    public void forgotPassword(String rawEmail) {
        String email = normalize(rawEmail);
        rateLimiter.hit("mail:reset:" + email, 1, Duration.ofSeconds(60), "Please wait a minute before asking for another code.");
        rateLimiter.hit("mail:reset-h:" + email, 5, Duration.ofHours(1), "Too many codes requested. Try again later.");
        userRepository.findByEmail(email).ifPresent(u -> mailService.sendPasswordResetCode(u.getEmail(), u.getUsername(),
                codeService.issue(u.getId(), AuthCode.Purpose.RESET_PASSWORD)));
    }

    /** Sets a new password using an emailed code, then signs out every session. */
    @Transactional(noRollbackFor = InvalidCodeException.class)
    public void resetPassword(ResetPasswordRequest request) {
        String email = normalize(request.email());
        rateLimiter.hit("reset:" + email, 10, Duration.ofMinutes(15), "Too many tries. Wait a few minutes and request a new code.");
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new PasswordMismatchException("Passwords do not match");
        }
        User user = userRepository.findByEmail(email).orElseThrow(() -> new InvalidCodeException(NO_CODE));
        PasswordPolicy.validate(request.newPassword(), user.getUsername(), user.getEmail());
        codeService.consume(user.getId(), AuthCode.Purpose.RESET_PASSWORD, request.code());

        setPassword(user, request.newPassword());
        user.setEmailVerified(true); // they proved they own the inbox
        userRepository.save(user);
        sessionVersions.evict(user.getId());
        rateLimiter.reset("login:id:" + user.getUsername().toLowerCase(Locale.ROOT));
        rateLimiter.reset("login:id:" + user.getEmail());
        mailService.sendPasswordChanged(user.getEmail(), user.getUsername());
        log.info("User {} reset their password", user.getId());
    }

    /** Changes the password after checking the current one; other sessions are signed out, this one gets a new token. */
    @Transactional
    public String changePassword(UUID userId, ChangePasswordRequest request) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResourceNotFoundException("User not found"));
        String key = "pwchange:" + userId;
        rateLimiter.check(key, 5, Duration.ofMinutes(15), "Too many wrong attempts. Try again in a few minutes.");
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            rateLimiter.record(key, Duration.ofMinutes(15));
            throw new PasswordRuleException("Your current password is incorrect.");
        }
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new PasswordMismatchException("Passwords do not match");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new PasswordRuleException("Choose a password you haven't used here just now.");
        }
        PasswordPolicy.validate(request.newPassword(), user.getUsername(), user.getEmail());

        setPassword(user, request.newPassword());
        userRepository.save(user);
        sessionVersions.evict(userId);
        rateLimiter.reset(key);
        mailService.sendPasswordChanged(user.getEmail(), user.getUsername());
        log.info("User {} changed their password", userId);
        return authService.issueToken(user);
    }

    private void setPassword(User user, String password) {
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setTokenVersion(user.getTokenVersion() + 1);
        user.setPasswordChangedAt(Instant.now());
    }

    private static String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
