package com.codearena.auth.exception;

/** Exceptions for the email-code, password and rate-limit flows (mapped in {@link AuthExceptionHandler}). */
public final class AuthFlowExceptions {

    private AuthFlowExceptions() {
    }

    /** Wrong, expired or used-up email code. */
    public static class InvalidCodeException extends RuntimeException {
        public InvalidCodeException(String message) {
            super(message);
        }
    }

    /** Correct password but the email address is not verified yet. */
    public static class EmailNotVerifiedException extends RuntimeException {
        private final String email;

        public EmailNotVerifiedException(String email) {
            super("Please verify your email address first. We've sent a code to your inbox.");
            this.email = email;
        }

        public String getEmail() {
            return email;
        }
    }

    /** Too many attempts in a time window. */
    public static class AuthRateLimitException extends RuntimeException {
        private final long retryAfterSeconds;

        public AuthRateLimitException(String message, long retryAfterSeconds) {
            super(message);
            this.retryAfterSeconds = retryAfterSeconds;
        }

        public long getRetryAfterSeconds() {
            return retryAfterSeconds;
        }
    }

    /** Password does not meet the policy, or the current password was wrong. */
    public static class PasswordRuleException extends RuntimeException {
        public PasswordRuleException(String message) {
            super(message);
        }
    }
}
