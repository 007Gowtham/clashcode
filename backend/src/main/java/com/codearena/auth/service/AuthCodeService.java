package com.codearena.auth.service;

import com.codearena.auth.entity.AuthCode;
import com.codearena.auth.exception.AuthFlowExceptions.InvalidCodeException;
import com.codearena.auth.repository.AuthCodeRepository;
import com.codearena.auth.security.JwtProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Issues and checks 6-digit email codes. Codes are stored as HMAC-SHA256 (keyed with the server secret),
 * expire after 15 minutes, allow 5 wrong tries and are single-use. Issuing a new code replaces older ones.
 */
@Slf4j
@Service
public class AuthCodeService {

    public static final Duration CODE_TTL = Duration.ofMinutes(15);
    public static final int MAX_ATTEMPTS = 5;

    private final AuthCodeRepository repository;
    private final byte[] key;
    private final SecureRandom random = new SecureRandom();

    public AuthCodeService(AuthCodeRepository repository, JwtProperties jwtProperties) {
        this.repository = repository;
        this.key = ("auth-code:" + jwtProperties.getSecret()).getBytes(StandardCharsets.UTF_8);
    }

    /** Creates a fresh code for the user (older codes for the same purpose stop working) and returns it in plain text. */
    @Transactional
    public String issue(UUID userId, AuthCode.Purpose purpose) {
        repository.deleteAllForUser(userId, purpose);
        String code = String.format("%06d", random.nextInt(1_000_000));
        Instant now = Instant.now();
        repository.save(AuthCode.builder()
                .userId(userId)
                .purpose(purpose)
                .codeHash(hash(userId, purpose, code))
                .expiresAt(now.plus(CODE_TTL))
                .attempts(0)
                .consumed(false)
                .createdAt(now)
                .build());
        return code;
    }

    /**
     * Checks a code and marks it used. Wrong tries are counted even though an exception is thrown
     * (callers use noRollbackFor = InvalidCodeException).
     */
    @Transactional(propagation = Propagation.REQUIRED, noRollbackFor = InvalidCodeException.class)
    public void consume(UUID userId, AuthCode.Purpose purpose, String code) {
        AuthCode stored = repository.findTopByUserIdAndPurposeAndConsumedFalseOrderByCreatedAtDesc(userId, purpose)
                .orElseThrow(() -> new InvalidCodeException("This code is no longer valid. Request a new one."));
        if (stored.getExpiresAt().isBefore(Instant.now())) {
            throw new InvalidCodeException("This code has expired. Request a new one.");
        }
        if (stored.getAttempts() >= MAX_ATTEMPTS) {
            throw new InvalidCodeException("Too many wrong tries. Request a new code.");
        }
        boolean ok = code != null && MessageDigest.isEqual(
                hash(userId, purpose, code.trim()).getBytes(StandardCharsets.US_ASCII),
                stored.getCodeHash().getBytes(StandardCharsets.US_ASCII));
        if (!ok) {
            stored.setAttempts(stored.getAttempts() + 1);
            repository.save(stored);
            int left = MAX_ATTEMPTS - stored.getAttempts();
            throw new InvalidCodeException(left > 0
                    ? "That code isn't right. " + left + (left == 1 ? " try" : " tries") + " left."
                    : "Too many wrong tries. Request a new code.");
        }
        stored.setConsumed(true);
        repository.save(stored);
    }

    /** Hourly cleanup of expired codes. */
    @Scheduled(fixedDelay = 3_600_000, initialDelay = 300_000)
    @Transactional
    public void purgeExpired() {
        int removed = repository.deleteExpiredBefore(Instant.now().minus(Duration.ofHours(1)));
        if (removed > 0) log.debug("Removed {} expired auth codes", removed);
    }

    private String hash(UUID userId, AuthCode.Purpose purpose, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] out = mac.doFinal((userId + ":" + purpose + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(out);
        } catch (Exception e) {
            throw new IllegalStateException("Could not hash code", e);
        }
    }
}
