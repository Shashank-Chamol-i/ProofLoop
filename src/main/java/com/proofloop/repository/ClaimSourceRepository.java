package com.proofloop.repository;

import com.proofloop.model.ClaimSource;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ClaimSourceRepository extends JpaRepository<ClaimSource, UUID> {
    boolean existsBySubClaimIdAndUrl(UUID subClaimId, String url);
    List<ClaimSource> findBySubClaimId(UUID subClaimId);
    List<ClaimSource> findBySubClaimIdAndCitedTrue(UUID subClaimId);
}