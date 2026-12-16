package com.codearena.ai.questions;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/**
 * An AI-generated question waiting for admin review. Nothing here is visible to players:
 * only {@code approve} copies it into the problems table.
 */
@Entity
@Table(name = "ai_question_drafts")
@Getter
@Setter
@NoArgsConstructor
public class QuestionDraft {

    public enum Status { GENERATING, READY, FAILED, APPROVED, DISCARDED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(nullable = false, length = 200)
    private String topic;

    @Column(nullable = false, length = 10)
    private String difficulty;

    @Column(length = 500)
    private String tags;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "tenora_job_id", length = 64)
    private String tenoraJobId;

    /** Tenora's GeneratedQuestion JSON; the admin's edits are saved over it. */
    @Column(name = "question_json", columnDefinition = "TEXT")
    private String questionJson;

    private Boolean validated;

    @Column(name = "validation_message", columnDefinition = "TEXT")
    private String validationMessage;

    @Column(name = "attempts_json", columnDefinition = "TEXT")
    private String attemptsJson;

    @Column(name = "nearest_json", columnDefinition = "TEXT")
    private String nearestJson;

    @Column(columnDefinition = "TEXT")
    private String error;

    @Column(name = "problem_id")
    private UUID problemId;

    @Column(name = "created_by", nullable = false)
    private UUID createdBy;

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
