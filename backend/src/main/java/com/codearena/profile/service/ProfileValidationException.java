package com.codearena.profile.service;

/** Bad profile input (unknown avatar, invalid nickname, nickname cooldown). Mapped to HTTP 400. */
public class ProfileValidationException extends RuntimeException {
    public ProfileValidationException(String message) {
        super(message);
    }
}
