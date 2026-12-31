package com.proofloop.model;

import com.proofloop.model.enums.RunStatus;
import com.proofloop.model.enums.Verdict;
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
@Table(name = "verification_runs")
@Getter
@Setter
@NoArgsConstructor
public class VerificationRun {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @Column(name = "original_claim", nullable = false, columnDefinition = "TEXT")
    private String originalClaim;

    @Enumerated(EnumType.STRING)
    @Column(name = "run_status", nullable = false, length = 20)
    private RunStatus runStatus = RunStatus.QUEUED;

    @Enumerated(EnumType.STRING)
    @Column(name = "overall_verdict", length = 20)
    private Verdict overallVerdict;

    @Column(name = "summary_text", columnDefinition = "TEXT")
    private String summaryText;

    @Column(name = "sub_claim_count", nullable = false)
    private int subClaimCount;

    @Column(name = "apis_called_count", nullable = false)
    private int apisCalledCount;

    @Column(name = "retries_healed_count", nullable = false)
    private int retriesHealedCount;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @OneToMany(mappedBy = "run", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("claimOrder ASC")
    private List<SubClaim> subClaims = new ArrayList<>();

    @OneToMany(mappedBy = "run")
    private List<ExecutionAttempt> attempts = new ArrayList<>();

    @OneToMany(mappedBy = "run", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("seqNo ASC")
    private List<RunEvent> events = new ArrayList<>();

    public VerificationRun(String originalClaim) {
        this.originalClaim = originalClaim;
    }

    public void addSubClaim(SubClaim subClaim) {
        subClaims.add(subClaim);
        subClaim.setRun(this);
        this.subClaimCount = subClaims.size();
    }

    public void addEvent(RunEvent event) {
        events.add(event);
        event.setRun(this);
    }
}