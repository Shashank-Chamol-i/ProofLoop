package com.proofloop.dto;

import com.proofloop.model.enums.RunStatus;
import com.proofloop.model.enums.Verdict;

import java.time.Instant;
import java.util.UUID;

public record RunSummaryResponse(
        UUID id,
        String originalClaim,
        RunStatus runStatus,
        Verdict overallVerdict,
        String summaryText,
        int subClaimCount,
        int apisCalledCount,
        int retriesHealedCount,
        String errorMessage,
        Instant createdAt,
        Instant completedAt
) {}