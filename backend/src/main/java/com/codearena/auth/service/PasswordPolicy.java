package com.codearena.auth.service;

import com.codearena.auth.exception.AuthFlowExceptions.PasswordRuleException;

import java.util.Locale;
import java.util.Set;

/** Password rules shared by register, reset and change: 8–72 chars, a letter and a digit, not trivially guessable. */
public final class PasswordPolicy {

    private static final Set<String> COMMON = Set.of(
            "password1", "password123", "passw0rd", "12345678a", "qwerty123", "iloveyou1", "abc12345",
            "letmein123", "welcome1", "admin123", "11111111a", "1q2w3e4r", "qwertyuiop1", "football1");

    private PasswordPolicy() {
    }

    public static void validate(String password, String username, String email) {
        if (password == null || password.length() < 8) {
            throw new PasswordRuleException("Password must be at least 8 characters.");
        }
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new PasswordRuleException("Password is too long (max 72 characters).");
        }
        if (!password.chars().anyMatch(Character::isLetter) || !password.chars().anyMatch(Character::isDigit)) {
            throw new PasswordRuleException("Password needs at least one letter and one number.");
        }
        String lower = password.toLowerCase(Locale.ROOT);
        if (COMMON.contains(lower)) {
            throw new PasswordRuleException("That password is too common. Pick something harder to guess.");
        }
        if (username != null && !username.isBlank() && lower.contains(username.toLowerCase(Locale.ROOT))) {
            throw new PasswordRuleException("Password must not contain your username.");
        }
        if (email != null && email.contains("@")) {
            String local = email.substring(0, email.indexOf('@')).toLowerCase(Locale.ROOT);
            if (local.length() >= 4 && lower.contains(local)) {
                throw new PasswordRuleException("Password must not contain your email address.");
            }
        }
    }
}
