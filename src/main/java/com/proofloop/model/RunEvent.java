package com.proofloop.model;

import com.proofloop.model.enums.RunEventType;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(
        name = "run_events",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_run_event_run_seq",
                columnNames = {"run_id", "seq_no"}
        ),
        indexes = @Index(name = "idx_events_run_seq", columnList = "run_id, seq_no")
)
@Getter
@Setter
@NoArgsConstructor
public class RunEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id", nullable = false, updatable = false)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "run_id", nullable = false)
    private VerificationRun run;

    @Column(name = "seq_no", nullable = false)
    private int seqNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "event_type", nullable = false, length = 30)
    private RunEventType eventType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sub_claim_id")
    private SubClaim subClaim;

    @Column(name = "payload_json", nullable = false, columnDefinition = "TEXT")
    private String payloadJson;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public RunEvent(VerificationRun run, int seqNo, RunEventType eventType, SubClaim subClaim, String payloadJson) {
        this.run = run;
        this.seqNo = seqNo;
        this.eventType = eventType;
        this.subClaim = subClaim;
        this.payloadJson = payloadJson;
    }
}