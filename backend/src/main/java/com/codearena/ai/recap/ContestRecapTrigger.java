package com.codearena.ai.recap;

import com.codearena.room.event.RoomEvent;
import com.codearena.room.event.RoomEventType;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** Starts the recap as soon as a room ends, after a short grace period for last-second judging. */
@Slf4j
@Component
public class ContestRecapTrigger {

    private static final int GRACE_SECONDS = 15;

    private final ContestRecapService service;
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "contest-recap");
        t.setDaemon(true);
        return t;
    });

    public ContestRecapTrigger(ContestRecapService service) {
        this.service = service;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onRoomEvent(RoomEvent event) {
        if (event.getType() != RoomEventType.ROOM_ENDED || event.getRoomId() == null) return;
        scheduler.schedule(() -> {
            try {
                service.getOrStart(event.getRoomId());
            } catch (Exception e) {
                log.warn("Contest recap for room {} failed to start: {}", event.getRoomId(), e.getMessage());
            }
        }, GRACE_SECONDS, TimeUnit.SECONDS);
    }
}
