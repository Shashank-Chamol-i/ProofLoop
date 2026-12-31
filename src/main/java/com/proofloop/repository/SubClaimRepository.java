package com.proofloop.repository;

import com.proofloop.model.SubClaim;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SubClaimRepository extends JpaRepository<SubClaim, UUID> {
    List<SubClaim> findByRunIdOrderByClaimOrderAsc(UUID runId);
}