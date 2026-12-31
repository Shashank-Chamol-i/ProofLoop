package com.proofloop.dto;

import java.util.UUID;

public record VerifyAcceptedResponse(UUID runId, String status) {}