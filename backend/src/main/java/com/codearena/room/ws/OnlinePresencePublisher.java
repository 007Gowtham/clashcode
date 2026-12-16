package com.codearena.room.ws;

import com.codearena.chat.service.GlobalChatService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

/**
 * Keeps every client's "Online players" list identical and live:
 * <ul>
 *   <li>any WebSocket close (tab closed, network drop, heartbeat timeout, not only a STOMP
 *       DISCONNECT frame) removes the session, so no ghost or missing users;</li>
 *   <li>each online/offline change broadcasts the full list on /topic/presence.online.</li>
 * </ul>
 * A client fetches GET /chat/online right after it connects for the initial list.
 */
@Slf4j
@Component
public class OnlinePresencePublisher {

    private final PresenceService presence;
    private final GlobalChatService chat;
    private final SimpMessagingTemplate messaging;

    public OnlinePresencePublisher(PresenceService presence, GlobalChatService chat, SimpMessagingTemplate messaging) {
        this.presence = presence;
        this.chat = chat;
        this.messaging = messaging;
    }

    @EventListener
    public void onSessionClosed(SessionDisconnectEvent event) {
        presence.removeSession(event.getSessionId());
    }

    @EventListener
    public void onPresenceChanged(PresenceService.PresenceChangedEvent event) {
        try {
            messaging.convertAndSend("/topic/presence.online", chat.onlinePlayers());
        } catch (Exception e) {
            log.warn("Could not broadcast online players: {}", e.getMessage());
        }
    }
}
