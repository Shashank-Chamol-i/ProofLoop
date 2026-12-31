package com.proofloop.repository;

import com.proofloop.model.ExecutionAttempt;
import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ExecutionAttemptRepository extends JpaRepository<ExecutionAttempt, UUID> {
    List<ExecutionAttempt> findByRunIdOrderByCreatedAtAsc(UUID runId);
    List<ExecutionAttempt> findBySubClaimIdOrderByCreatedAtAsc(UUID subClaimId);
    int countByRunIdAndStepTypeNot(UUID runId, AttemptStepType stepType);
    int countByRunIdAndStepTypeAndOutcome(UUID runId, AttemptStepType stepType, AttemptOutcome outcome);
}