package com.proofloop.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "claim_sources",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_claim_source_sub_claim_url",
                columnNames = {"sub_claim_id", "url"}
        ),
        indexes = @Index(name = "idx_sources_sub_claim_id", columnList = "sub_claim_id")
)
@Getter
@Setter
@NoArgsConstructor
public class ClaimSource {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sub_claim_id", nullable = false)
    private SubClaim subClaim;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "attempt_id", nullable = false)
    private ExecutionAttempt attempt;

    @Column(name = "url", nullable = false, length = 2048)
    private String url;

    @Column(name = "provider_id", nullable = false, length = 80)
    private String providerId;

    @Column(name = "is_cited", nullable = false)
    private boolean cited;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public ClaimSource(SubClaim subClaim, ExecutionAttempt attempt, String url, String providerId) {
        this.subClaim = subClaim;
        this.attempt = attempt;
        this.url = url;
        this.providerId = providerId;
    }
}