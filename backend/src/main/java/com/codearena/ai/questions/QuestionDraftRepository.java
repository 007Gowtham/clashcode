package com.codearena.ai.questions;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface QuestionDraftRepository extends JpaRepository<QuestionDraft, UUID> {
    List<QuestionDraft> findByStatus(String status);

    List<QuestionDraft> findTop30ByStatusNotOrderByCreatedAtDesc(String status);
}
