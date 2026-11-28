package com.codearena.auth.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Refuses to run with development defaults when APP_ENV=production
 * (dev JWT secret, insecure cookies, no SMTP server, codes written to the log, localhost URLs).
 */
@Slf4j
@Component
public class ProductionSafetyCheck {

    static final String DEV_SECRET_MARKER = "verySecretJwtSigningKeyForCodeArena";

    @Value("${app.env:development}")
    private String env;
    @Value("${jwt.secret}")
    private String jwtSecret;
    @Value("${jwt.cookie-secure:false}")
    private boolean cookieSecure;
    @Value("${spring.mail.host:}")
    private String mailHost;
    @Value("${app.mail.log-codes:false}")
    private boolean logCodes;
    @Value("${cors.allowed-origins:}")
    private String corsOrigins;

    @EventListener(ApplicationReadyEvent.class)
    public void check() {
        List<String> problems = problems();
        if (!"production".equalsIgnoreCase(env)) {
            if (jwtSecret.startsWith(DEV_SECRET_MARKER)) {
                log.warn("Using the development JWT secret. Set JWT_SECRET (and APP_ENV=production) before deploying.");
            }
            return;
        }
        if (!problems.isEmpty()) {
            problems.forEach(p -> log.error("Production config problem: {}", p));
            throw new IllegalStateException("Unsafe production configuration: " + String.join("; ", problems));
        }
        log.info("Production configuration checks passed");
    }

    List<String> problems() {
        List<String> out = new ArrayList<>();
        if (jwtSecret == null || jwtSecret.startsWith(DEV_SECRET_MARKER) || jwtSecret.getBytes(StandardCharsets.UTF_8).length < 32) {
            out.add("JWT_SECRET must be set to a random value of at least 32 bytes");
        }
        if (!cookieSecure) out.add("JWT_COOKIE_SECURE must be true (HTTPS)");
        if (mailHost == null || mailHost.isBlank() || mailHost.equalsIgnoreCase("mailpit")) {
            out.add("MAIL_HOST must point at a real SMTP server so users get their codes (not Mailpit)");
        }
        if (logCodes) out.add("MAIL_LOG_CODES must be false");
        if (corsOrigins == null || corsOrigins.isBlank() || corsOrigins.contains("localhost") || corsOrigins.contains("*")) {
            out.add("CORS_ALLOWED_ORIGINS must list your real site origin(s)");
        }
        return out;
    }
}
