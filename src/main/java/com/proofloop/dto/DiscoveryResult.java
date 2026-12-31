package com.proofloop.dto;

import java.util.List;

public record DiscoveryResult(
        boolean ok,
        List<DiscoveredRoute> usableRoutes,
        String skippedConnectProvider,
        String skippedConnectUrl,
        int httpStatus,
        int latencyMs,
        String errorMessage
) {}