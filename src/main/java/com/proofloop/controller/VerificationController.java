package com.proofloop.controller;

import com.proofloop.dto.RunDetailResponse;
import com.proofloop.dto.RunSummaryResponse;
import com.proofloop.dto.VerifyAcceptedResponse;
import com.proofloop.dto.VerifyRequest;
import com.proofloop.service.RunEventService;
import com.proofloop.service.VerificationOrchestrator;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class VerificationController {

    private final VerificationOrchestrator orchestrator;
    private final RunEventService eventService;

    @PostMapping("/verify")
    public ResponseEntity<?> startVerification(@RequestBody VerifyRequest request) {
        try {
            UUID runId = orchestrator.startVerification(request != null ? request.claim() : null);
            return ResponseEntity.status(HttpStatus.ACCEPTED)
                    .body(new VerifyAcceptedResponse(runId, "RUNNING"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping(value = "/verify/{runId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamRun(
            @PathVariable UUID runId,
            @RequestHeader(value = "Last-Event-ID", required = false) String lastEventIdHeader,
            @RequestParam(value = "lastSeq", defaultValue = "0") int lastSeqParam
    ) {
        int lastSeq = lastSeqParam;
        if (lastEventIdHeader != null && !lastEventIdHeader.isBlank()) {
            try {
                lastSeq = Math.max(lastSeq, Integer.parseInt(lastEventIdHeader.trim()));
            } catch (NumberFormatException ignored) {
            }
        }
        return eventService.subscribe(runId, lastSeq);
    }

    @GetMapping("/verify/{runId}")
    public ResponseEntity<?> getRun(@PathVariable UUID runId) {
        try {
            RunDetailResponse detail = orchestrator.getRunDetails(runId);
            return ResponseEntity.ok(detail);
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/runs")
    public List<RunSummaryResponse> listRecentRuns() {
        return orchestrator.listRecentRuns();
    }
}