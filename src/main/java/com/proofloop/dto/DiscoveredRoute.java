package com.proofloop.dto;

public record DiscoveredRoute(
        String providerId,
        String routeId,
        String authPolicy,
        String authStatus,
        String method,
        String path,
        String cardSummary,
        String schemaJson,
        String learnedQuirks,
        String connectUrl
) {
    public boolean isCallableWithoutConnect() {
        return authStatus == null
                || authStatus.isBlank()
                || "public".equalsIgnoreCase(authStatus)
                || "ready".equalsIgnoreCase(authStatus)
                || "instant".equalsIgnoreCase(authStatus);
    }
}