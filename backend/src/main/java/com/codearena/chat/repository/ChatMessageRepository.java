package com.codearena.chat.repository;

import com.codearena.chat.domain.ChatMessage;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, UUID> {

    /** Global chat, newest first; callers reverse for display. */
    List<ChatMessage> findAllByRoomIdIsNullOrderByCreatedAtDesc(Pageable pageable);

    /** One room's chat, newest first. */
    List<ChatMessage> findAllByRoomIdOrderByCreatedAtDesc(UUID roomId, Pageable pageable);
}
