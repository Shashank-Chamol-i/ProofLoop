package com.proofloop.model;

import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(
        name = "execution_attempts",
        indexes = {
                @Index(name = "idx_attempts_run_id", columnList = "run_id"),
                @Index(name = "idx_attempts_sub_claim_id", columnList = "sub_claim_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class ExecutionAttempt {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "run_id", nullable = false)
    private VerificationRun run;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sub_claim_id", nullable = false)
    private SubClaim subClaim;

    @Enumerated(EnumType.STRING)
    @Column(name = "step_type", nullable = false, length = 20)
    private AttemptStepType stepType;

    @Column(name = "attempt_no", nullable = false)
    private int attemptNo;

    @Column(name = "provider_id", length = 80)
    private String providerId;

    @Column(name = "route_id", length = 160)
    private String routeId;

    @Column(name = "auth_status", length = 25)
    private String authStatus;

    @Column(name = "learned_quirks", columnDefinition = "TEXT")
    private String learnedQuirks;

    @Column(name = "sanitized_params", columnDefinition = "TEXT")
    private String sanitizedParams;

    @Column(name = "response_excerpt", columnDefinition = "TEXT")
    private String responseExcerpt;

    @Column(name = "http_status")
    private Integer httpStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "outcome", nullable = false, length = 25)
    private AttemptOutcome outcome;

    @Column(name = "fix_diff", columnDefinition = "TEXT")
    private String fixDiff;

    @Column(name = "latency_ms")
    private Integer latencyMs;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @OneToMany(mappedBy = "attempt")
    private List<ClaimSource> sources = new ArrayList<>();
}