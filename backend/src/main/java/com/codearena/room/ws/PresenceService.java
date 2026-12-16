package com.codearena.room.ws;

import org.springframework.context.ApplicationEventPublisher;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Handles online presence tracking separately from persistent room membership.
 * Disconnects do NOT remove players from their rooms.
 */
@Slf4j
@Service
public class PresenceService {

    // Map of userId -> Set of active WebSocket session IDs
    private final Map<UUID, Set<String>> userSessions = new ConcurrentHashMap<>();

    // Map of sessionId -> userId
    private final Map<String, UUID> sessionToUser = new ConcurrentHashMap<>();

    private final ApplicationEventPublisher events;

    /** Published when a user goes online (first session) or offline (last session closed). */
    public record PresenceChangedEvent(UUID userId, boolean online) {}

    public PresenceService(MeterRegistry meterRegistry, ApplicationEventPublisher events) {
        this.events = events;
        Gauge.builder("websocket_connections", this, PresenceService::getActiveConnectionCount)
                .description("Number of active WebSocket connections")
                .register(meterRegistry);
    }

    public void registerSession(UUID userId, String sessionId) {
        boolean wasOnline = isUserOnline(userId);
        userSessions.computeIfAbsent(userId, k -> ConcurrentHashMap.newKeySet()).add(sessionId);
        sessionToUser.put(sessionId, userId);
        if (!wasOnline) {
            events.publishEvent(new PresenceChangedEvent(userId, true));
        }
        log.debug("User {} connected session {}. Total user sessions: {}",
                userId, sessionId, userSessions.get(userId).size());
    }

    public void removeSession(String sessionId) {
        UUID userId = sessionToUser.remove(sessionId);
        if (userId != null) {
            Set<String> sessions = userSessions.get(userId);
            if (sessions != null) {
                sessions.remove(sessionId);
                if (sessions.isEmpty()) {
                    userSessions.remove(userId);
                    log.debug("User {} went completely offline", userId);
                    events.publishEvent(new PresenceChangedEvent(userId, false));
                }
            }
        }
    }

    public boolean isUserOnline(UUID userId) {
        Set<String> sessions = userSessions.get(userId);
        return sessions != null && !sessions.isEmpty();
    }

    /** Snapshot of users with at least one open WebSocket session. */
    public Set<UUID> onlineUserIds() {
        return Set.copyOf(userSessions.keySet());
    }

    public double getActiveConnectionCount() {
        return sessionToUser.size();
    }
}

