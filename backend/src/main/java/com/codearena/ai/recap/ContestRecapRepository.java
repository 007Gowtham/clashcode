package com.codearena.ai.recap;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ContestRecapRepository extends JpaRepository<ContestRecap, UUID> {
    List<ContestRecap> findByStatus(String status);
}
