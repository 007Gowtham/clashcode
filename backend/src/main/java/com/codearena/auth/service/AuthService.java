package com.codearena.auth.service;

import com.codearena.auth.dto.LoginRequest;
import com.codearena.auth.dto.LoginResult;
import com.codearena.auth.dto.RegisterRequest;
import com.codearena.auth.dto.UserResponse;
import com.codearena.auth.entity.AuthCode;
import com.codearena.auth.entity.Role;
import com.codearena.auth.entity.User;
import com.codearena.auth.exception.AuthFlowExceptions.AuthRateLimitException;
import com.codearena.auth.exception.AuthFlowExceptions.EmailNotVerifiedException;
import com.codearena.auth.exception.DuplicateResourceException;
import com.codearena.auth.exception.InvalidCredentialsException;
import com.codearena.auth.exception.PasswordMismatchException;
import com.codearena.auth.exception.ResourceNotFoundException;
import com.codearena.auth.repository.UserRepository;
import com.codearena.auth.security.JwtService;
import com.codearena.profile.dto.ProfileDto;
import com.codearena.profile.service.ProfileService;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
public class AuthService {

    static final Duration LOGIN_WINDOW = Duration.ofMinutes(15);
    static final int MAX_FAILS_PER_ACCOUNT = 5;
    static final int MAX_FAILS_PER_IP = 30;
    static final String LOGIN_LOCKED = "Too many failed sign-in attempts. Try again in a few minutes or reset your password.";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final ProfileService profileService;
    private final AuthCodeService codeService;
    private final MailService mailService;
    private final AuthRateLimiter rateLimiter;

    private final Counter registerSuccessCounter;
    private final Counter registerFailureCounter;
    private final Counter loginSuccessCounter;
    private final Counter loginFailureCounter;

    private volatile String dummyHash;

    public AuthService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       JwtService jwtService,
                       ProfileService profileService,
                       AuthCodeService codeService,
                       MailService mailService,
                       AuthRateLimiter rateLimiter,
                       MeterRegistry meterRegistry) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.profileService = profileService;
        this.codeService = codeService;
        this.mailService = mailService;
        this.rateLimiter = rateLimiter;

        this.registerSuccessCounter = Counter.builder("auth.register.success")
                .description("Number of successful user registrations")
                .register(meterRegistry);
        this.registerFailureCounter = Counter.builder("auth.register.failure")
                .description("Number of failed user registrations")
                .register(meterRegistry);
        this.loginSuccessCounter = Counter.builder("auth.login.success")
                .description("Number of successful user logins")
                .register(meterRegistry);
        this.loginFailureCounter = Counter.builder("auth.login.failure")
                .description("Number of failed user logins")
                .register(meterRegistry);
    }

    /** Creates an unverified account and emails a 6-digit verification code. */
    @Transactional
    public UserResponse register(RegisterRequest request) {
        try {
            if (!request.getPassword().equals(request.getConfirmPassword())) {
                throw new PasswordMismatchException("Passwords do not match");
            }

            String username = request.getUsername().trim();
            String email = request.getEmail().trim().toLowerCase(Locale.ROOT);
            PasswordPolicy.validate(request.getPassword(), username, email);

            if (userRepository.existsByUsernameIgnoreCase(username)) {
                throw new DuplicateResourceException("Username is already taken");
            }
            if (userRepository.existsByEmail(email)) {
                throw new DuplicateResourceException("Email is already registered");
            }

            User savedUser = userRepository.save(User.builder()
                    .username(username)
                    .email(email)
                    .passwordHash(passwordEncoder.encode(request.getPassword()))
                    .emailVerified(false)
                    .tokenVersion(0)
                    .createdAt(Instant.now())
                    .build());

            sendVerificationCode(savedUser);
            registerSuccessCounter.increment();
            log.info("Registered user {} (email not verified yet)", savedUser.getId());
            return withProfile(UserResponse.fromEntity(savedUser));
        } catch (RuntimeException e) {
            registerFailureCounter.increment();
            throw e;
        }
    }

    public LoginResult login(LoginRequest request) {
        return login(request, "unknown");
    }

    /**
     * Checks the password. Repeated failures lock the account name (and the client IP) for 15 minutes.
     * A correct password on an unverified account sends a fresh code and answers EMAIL_NOT_VERIFIED.
     */
    @Transactional(noRollbackFor = {EmailNotVerifiedException.class, InvalidCredentialsException.class})
    public LoginResult login(LoginRequest request, String clientIp) {
        String identifier = request.getIdentifier().trim();
        String idKey = "login:id:" + identifier.toLowerCase(Locale.ROOT);
        String ipKey = "login:ip:" + clientIp;
        rateLimiter.check(idKey, MAX_FAILS_PER_ACCOUNT, LOGIN_WINDOW, LOGIN_LOCKED);
        rateLimiter.check(ipKey, MAX_FAILS_PER_IP, LOGIN_WINDOW, LOGIN_LOCKED);

        Optional<User> userOptional = identifier.contains("@")
                ? userRepository.findByEmail(identifier.toLowerCase(Locale.ROOT))
                : userRepository.findByUsernameIgnoreCase(identifier);

        boolean passwordOk;
        if (userOptional.isPresent()) {
            passwordOk = passwordEncoder.matches(request.getPassword(), userOptional.get().getPasswordHash());
        } else {
            // Same work as a real check so response time doesn't reveal which accounts exist
            passwordEncoder.matches(request.getPassword(), dummyHash());
            passwordOk = false;
        }

        if (!passwordOk) {
            rateLimiter.record(idKey, LOGIN_WINDOW);
            rateLimiter.record(ipKey, LOGIN_WINDOW);
            loginFailureCounter.increment();
            log.warn("Login failed (identifier hash {})", Integer.toHexString(identifier.toLowerCase(Locale.ROOT).hashCode()));
            throw new InvalidCredentialsException("Invalid credentials");
        }

        User user = userOptional.get();
        rateLimiter.reset(idKey);

        if (!user.isEmailVerified()) {
            sendVerificationCode(user);
            throw new EmailNotVerifiedException(user.getEmail());
        }

        loginSuccessCounter.increment();
        log.info("User {} logged in", user.getId());
        return LoginResult.builder()
                .user(withProfile(UserResponse.fromEntity(user)))
                .token(issueToken(user))
                .build();
    }

    @Transactional(readOnly = true)
    public UserResponse getCurrentUser(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        return withProfile(UserResponse.fromEntity(user));
    }

    /** Signed JWT carrying the user's role and current token version. */
    public String issueToken(User user) {
        String role = user.getRole() != null ? user.getRole().name() : Role.ROLE_USER.name();
        return jwtService.generateToken(user.getId(), user.getUsername(), role, user.getTokenVersion());
    }

    /** Emails a new verification code unless one was sent in the last minute (silently skipped then). */
    void sendVerificationCode(User user) {
        try {
            rateLimiter.hit("mail:verify:" + user.getEmail(), 1, Duration.ofSeconds(60), "wait");
            rateLimiter.hit("mail:verify-h:" + user.getEmail(), 6, Duration.ofHours(1), "wait");
        } catch (AuthRateLimitException e) {
            return;
        }
        String code = codeService.issue(user.getId(), AuthCode.Purpose.VERIFY_EMAIL);
        mailService.sendVerificationCode(user.getEmail(), user.getUsername(), code);
    }

    /** Adds the public profile (nickname, avatar) to an account response. */
    public UserResponse withProfile(UserResponse response) {
        ProfileDto p = profileService.get(response.getId());
        response.setNickname(p.nickname());
        response.setDisplayName(p.displayName());
        response.setAvatarKey(p.avatarKey());
        response.setNicknameChangeableAt(p.nicknameChangeableAt());
        response.setProfileComplete(p.complete());
        return response;
    }

    private String dummyHash() {
        String h = dummyHash;
        if (h == null) {
            h = passwordEncoder.encode("timing-equaliser-" + UUID.randomUUID());
            dummyHash = h;
        }
        return h;
    }
}
