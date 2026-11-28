package com.codearena.auth.service;

import com.codearena.auth.exception.AuthFlowExceptions.AuthRateLimitException;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory sliding-window limiter for auth endpoints (login failures, code emails, registrations).
 * Keys are strings such as "login:id:alice" or "mail:verify:bob@example.com".
 * Single-instance only; move to Redis when the backend runs on several nodes.
 */
@Component
public class AuthRateLimiter {

    private static final int MAX_KEYS = 50_000;

    private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
    private final Clock clock;

    public AuthRateLimiter() {
        this(Clock.systemUTC());
    }

    AuthRateLimiter(Clock clock) {
        this.clock = clock;
    }

    /** Records one hit for key; throws if that makes more than max hits inside window. */
    public void hit(String key, int max, Duration window, String message) {
        long now = clock.millis();
        Deque<Long> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            prune(q, now, window);
            if (q.size() >= max) {
                throw new AuthRateLimitException(message, retryAfter(q, now, window));
            }
            q.addLast(now);
        }
        if (hits.size() > MAX_KEYS) {
            cleanup(window);
        }
    }

    /** Throws if key already has max hits inside window, without recording a new one. */
    public void check(String key, int max, Duration window, String message) {
        Deque<Long> q = hits.get(key);
        if (q == null) return;
        long now = clock.millis();
        synchronized (q) {
            prune(q, now, window);
            if (q.size() >= max) {
                throw new AuthRateLimitException(message, retryAfter(q, now, window));
            }
        }
    }

    /** Records a hit without checking (e.g. a failed login). */
    public void record(String key, Duration window) {
        long now = clock.millis();
        Deque<Long> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            prune(q, now, window);
            q.addLast(now);
        }
    }

    public void reset(String key) {
        hits.remove(key);
    }

    private static void prune(Deque<Long> q, long now, Duration window) {
        long cutoff = now - window.toMillis();
        while (!q.isEmpty() && q.peekFirst() <= cutoff) {
            q.pollFirst();
        }
    }

    private static long retryAfter(Deque<Long> q, long now, Duration window) {
        Long oldest = q.peekFirst();
        long ms = oldest == null ? 0 : oldest + window.toMillis() - now;
        return Math.max(1, (ms + 999) / 1000);
    }

    private void cleanup(Duration window) {
        long now = clock.millis();
        hits.entrySet().removeIf(e -> {
            synchronized (e.getValue()) {
                prune(e.getValue(), now, Duration.ofHours(1).compareTo(window) > 0 ? Duration.ofHours(1) : window);
                return e.getValue().isEmpty();
            }
        });
    }
}
