package com.codearena.auth.repository;

import com.codearena.auth.entity.AuthCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface AuthCodeRepository extends JpaRepository<AuthCode, UUID> {

    Optional<AuthCode> findTopByUserIdAndPurposeAndConsumedFalseOrderByCreatedAtDesc(UUID userId, AuthCode.Purpose purpose);

    @Modifying
    @Query("delete from AuthCode c where c.userId = :userId and c.purpose = :purpose")
    void deleteAllForUser(@Param("userId") UUID userId, @Param("purpose") AuthCode.Purpose purpose);

    @Modifying
    @Query("delete from AuthCode c where c.expiresAt < :before")
    int deleteExpiredBefore(@Param("before") Instant before);
}
