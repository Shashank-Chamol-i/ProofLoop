package com.proofloop.repository;

import com.proofloop.model.RunEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RunEventRepository extends JpaRepository<RunEvent, Long> {
    List<RunEvent> findByRunIdOrderBySeqNoAsc(UUID runId);
    List<RunEvent> findByRunIdAndSeqNoGreaterThanOrderBySeqNoAsc(UUID runId, int lastSeqNo);
    Optional<RunEvent> findTopByRunIdOrderBySeqNoDesc(UUID runId);
}