package com.proofloop.dto;

import java.util.List;

public record ExecuteResult(
        boolean succeeded,
        List<String> providerIdsUsed,
        List<String> excerpts,
        List<String> collectedUrls,
        String connectProvider,
        String connectUrl,
        int healedCount,
        String finalError
) {}