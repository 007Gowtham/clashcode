package com.codearena.auth.security;

import com.codearena.auth.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Checks that a JWT's token version ("tv" claim) still matches the user's current token_version.
 * Changing or resetting a password bumps the version, which signs out every older session.
 * Lookups are cached for a short time so normal requests don't all hit the database.
 */
@Service
public class SessionVersionService {

    private static final long CACHE_MS = 30_000;

    private record Entry(int version, long loadedAt) {
    }

    private final UserRepository userRepository;
    private final Map<UUID, Entry> cache = new ConcurrentHashMap<>();

    public SessionVersionService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /** True when the user still exists and tokenVersion is the current one. */
    public boolean isCurrent(UUID userId, int tokenVersion) {
        long now = System.currentTimeMillis();
        Entry e = cache.get(userId);
        boolean miss = e == null || now - e.loadedAt() > CACHE_MS;
        io.micrometer.core.instrument.Metrics.counter("app_cache_requests", "cache", "session_version", "result", miss ? "miss" : "hit").increment();
        if (miss) {
            Integer version = userRepository.findById(userId).map(u -> u.getTokenVersion()).orElse(null);
            if (version == null) {
                cache.remove(userId);
                return false;
            }
            e = new Entry(version, now);
            cache.put(userId, e);
            if (cache.size() > 100_000) cache.clear();
        }
        return e.version() == tokenVersion;
    }

    /** Call after changing a user's token version. */
    public void evict(UUID userId) {
        cache.remove(userId);
    }
}
