package com.proofloop.model;

import com.proofloop.model.enums.SubClaimStatus;
import com.proofloop.model.enums.Verdict;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "sub_claims", indexes = @Index(name = "idx_sub_claims_run_id", columnList = "run_id"))
@Getter
@Setter
@NoArgsConstructor
public class SubClaim {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "run_id", nullable = false)
    private VerificationRun run;

    @Column(name = "claim_order", nullable = false)
    private int claimOrder;

    @Column(name = "claim_text", nullable = false, columnDefinition = "TEXT")
    private String claimText;

    @Column(name = "search_hint", nullable = false, length = 160)
    private String searchHint;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private SubClaimStatus status = SubClaimStatus.PENDING;

    @Enumerated(EnumType.STRING)
    @Column(name = "verdict", length = 20)
    private Verdict verdict;

    @Column(name = "reason", columnDefinition = "TEXT")
    private String reason;

    @Column(name = "connect_provider", length = 80)
    private String connectProvider;

    @Column(name = "connect_url", columnDefinition = "TEXT")
    private String connectUrl;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @OneToMany(mappedBy = "subClaim", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ExecutionAttempt> attempts = new ArrayList<>();

    @OneToMany(mappedBy = "subClaim", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ClaimSource> sources = new ArrayList<>();

    public SubClaim(int claimOrder, String claimText, String searchHint) {
        this.claimOrder = claimOrder;
        this.claimText = claimText;
        this.searchHint = searchHint;
    }

    public void addAttempt(ExecutionAttempt attempt) {
        attempts.add(attempt);
        attempt.setSubClaim(this);
        attempt.setRun(this.run);
    }

    public void addSource(ClaimSource source) {
        sources.add(source);
        source.setSubClaim(this);
    }
}