package com.codearena.chat.controller;

import com.codearena.auth.security.UserPrincipal;
import com.codearena.chat.dto.ChatMessageDto;
import com.codearena.chat.dto.OnlinePlayerDto;
import com.codearena.chat.dto.SendChatMessageRequest;
import com.codearena.chat.service.GlobalChatService;
import com.codearena.room.ws.StompPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

/**
 * Dashboard global chat.
 * <ul>
 *   <li>REST {@code GET /chat/global?limit=50} — recent history (signed-in users).</li>
 *   <li>STOMP {@code SEND /app/chat.global {"content": "..."}} — post a message; it is broadcast on
 *       {@code /topic/chat.global}. Only connections authenticated at the WebSocket handshake can send.</li>
 * </ul>
 */
@RestController
@RequestMapping("/chat")
@RequiredArgsConstructor
public class GlobalChatController {

    private final GlobalChatService globalChatService;

    @GetMapping("/global")
    public ResponseEntity<List<ChatMessageDto>> recent(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(defaultValue = "50") int limit) {
        return ResponseEntity.ok(globalChatService.recent(limit));
    }

    /** Players who currently have ClashCode open (dashboard "Online players"). */
    @GetMapping("/online")
    public ResponseEntity<List<OnlinePlayerDto>> online(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(globalChatService.onlinePlayers());
    }

    /** Fallback for clients without a socket: same rules as the STOMP path. */
    @PostMapping("/global")
    public ResponseEntity<ChatMessageDto> post(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody SendChatMessageRequest request) {
        return globalChatService.send(principal.getId(), request.content())
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.unprocessableEntity().build());
    }

    /** A room's lobby chat history (active members only). */
    @GetMapping("/room/{roomId}")
    public ResponseEntity<List<ChatMessageDto>> roomRecent(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID roomId,
            @RequestParam(defaultValue = "50") int limit) {
        return ResponseEntity.ok(globalChatService.recentInRoom(roomId, principal.getId(), limit));
    }

    /** Post to a room's lobby chat without a socket (active members only). */
    @PostMapping("/room/{roomId}")
    public ResponseEntity<ChatMessageDto> roomPost(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID roomId,
            @RequestBody SendChatMessageRequest request) {
        return globalChatService.sendToRoom(roomId, principal.getId(), request.content())
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.unprocessableEntity().build());
    }

    /** STOMP {@code SEND /app/chat.room.{roomId}} — broadcast on {@code /topic/room.{roomId}.chat}. */
    @MessageMapping("/chat.room.{roomId}")
    public void sendToRoom(@DestinationVariable String roomId, @Payload SendChatMessageRequest request, Principal principal) {
        if (!(principal instanceof StompPrincipal stompPrincipal)) {
            return;
        }
        try {
            globalChatService.sendToRoom(UUID.fromString(roomId), UUID.fromString(stompPrincipal.getName()), request.content());
        } catch (IllegalArgumentException ignored) {
            // malformed room id: ignore
        }
    }

    @MessageMapping("/chat.global")
    public void send(@Payload SendChatMessageRequest request, Principal principal) {
        if (!(principal instanceof StompPrincipal stompPrincipal)) {
            return; // anonymous socket: ignore
        }
        globalChatService.send(UUID.fromString(stompPrincipal.getName()), request.content());
    }
}
