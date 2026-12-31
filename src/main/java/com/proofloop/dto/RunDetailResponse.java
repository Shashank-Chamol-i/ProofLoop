package com.proofloop.dto;

import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import com.proofloop.model.enums.RunEventType;
import com.proofloop.model.enums.SubClaimStatus;
import com.proofloop.model.enums.Verdict;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record RunDetailResponse(
        RunSummaryResponse run,
        List<SubClaimView> subClaims,
        List<AttemptView> attempts,
        List<EventView> events
) {
    public record SubClaimView(
            UUID id,
            int claimOrder,
            String claimText,
            String searchHint,
            SubClaimStatus status,
            Verdict verdict,
            String reason,
            String connectProvider,
            String connectUrl,
            List<SourceView> sources
    ) {}

    public record SourceView(
            String url,
            String providerId,
            boolean cited
    ) {}

    public record AttemptView(
            UUID id,
            UUID subClaimId,
            AttemptStepType stepType,
            int attemptNo,
            String providerId,
            String routeId,
            String authStatus,
            String learnedQuirks,
            String sanitizedParams,
            Integer httpStatus,
            AttemptOutcome outcome,
            String fixDiff,
            Integer latencyMs,
            Instant createdAt
    ) {}

    public record EventView(
            int seqNo,
            RunEventType eventType,
            UUID subClaimId,
            String payloadJson,
            Instant createdAt
    ) {}
}