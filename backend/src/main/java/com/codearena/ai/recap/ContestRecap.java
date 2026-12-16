package com.codearena.ai.recap;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** The stored end-of-contest recap of one room: computed stats plus the AI write-up from Tenora. */
@Entity
@Table(name = "contest_recaps")
@Getter
@Setter
@NoArgsConstructor
public class ContestRecap {

    public enum Status { PENDING, DONE, FAILED, SKIPPED }

    @Id
    @Column(name = "room_id", nullable = false)
    private UUID roomId;

    @Column(name = "status", nullable = false, length = 20)
    private String status;

    @Column(name = "tenora_job_id", length = 64)
    private String tenoraJobId;

    @Column(name = "stats_json", columnDefinition = "TEXT")
    private String statsJson;

    @Column(name = "summary_json", columnDefinition = "TEXT")
    private String summaryJson;

    @Column(name = "error", columnDefinition = "TEXT")
    private String error;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
