package com.codearena.auth.exception;

import com.codearena.auth.exception.AuthFlowExceptions.AuthRateLimitException;
import com.codearena.auth.exception.AuthFlowExceptions.EmailNotVerifiedException;
import com.codearena.auth.exception.AuthFlowExceptions.InvalidCodeException;
import com.codearena.auth.exception.AuthFlowExceptions.PasswordRuleException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class AuthExceptionHandler {

    @ExceptionHandler(InvalidCodeException.class)
    public ResponseEntity<Map<String, Object>> invalidCode(InvalidCodeException ex) {
        return ResponseEntity.badRequest().body(body(HttpStatus.BAD_REQUEST, "INVALID_CODE", ex.getMessage()));
    }

    @ExceptionHandler(PasswordRuleException.class)
    public ResponseEntity<Map<String, Object>> passwordRule(PasswordRuleException ex) {
        return ResponseEntity.badRequest().body(body(HttpStatus.BAD_REQUEST, "PASSWORD_RULE", ex.getMessage()));
    }

    @ExceptionHandler(EmailNotVerifiedException.class)
    public ResponseEntity<Map<String, Object>> notVerified(EmailNotVerifiedException ex) {
        Map<String, Object> body = body(HttpStatus.FORBIDDEN, "EMAIL_NOT_VERIFIED", ex.getMessage());
        body.put("email", ex.getEmail());
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(body);
    }

    @ExceptionHandler(AuthRateLimitException.class)
    public ResponseEntity<Map<String, Object>> rateLimited(AuthRateLimitException ex) {
        Map<String, Object> body = body(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", ex.getMessage());
        body.put("retryAfterSeconds", ex.getRetryAfterSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(ex.getRetryAfterSeconds()))
                .body(body);
    }

    private static Map<String, Object> body(HttpStatus status, String code, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now());
        body.put("status", status.value());
        body.put("error", status.getReasonPhrase());
        body.put("code", code);
        body.put("message", message);
        return body;
    }
}
