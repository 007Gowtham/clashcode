package com.codearena.chat.dto;

/** Payload a client sends to /app/chat.global. */
public record SendChatMessageRequest(String content) {
}
