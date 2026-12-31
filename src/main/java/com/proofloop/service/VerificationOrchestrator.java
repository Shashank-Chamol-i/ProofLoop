package com.proofloop.service;

import com.proofloop.dto.DiscoveredRoute;
import com.proofloop.dto.DiscoveryResult;
import com.proofloop.dto.ExecuteResult;
import com.proofloop.dto.RunDetailResponse;
import com.proofloop.dto.RunSummaryResponse;
import com.proofloop.dto.SubClaimDraft;
import com.proofloop.dto.SubClaimJudgment;
import com.proofloop.model.ClaimSource;
import com.proofloop.model.ExecutionAttempt;
import com.proofloop.model.RunEvent;
import com.proofloop.model.SubClaim;
import com.proofloop.model.VerificationRun;
import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import com.proofloop.model.enums.RunEventType;
import com.proofloop.model.enums.RunStatus;
import com.proofloop.model.enums.SubClaimStatus;
import com.proofloop.model.enums.Verdict;
import com.proofloop.repository.ClaimSourceRepository;
import com.proofloop.repository.ExecutionAttemptRepository;
import com.proofloop.repository.RunEventRepository;
import com.proofloop.repository.SubClaimRepository;
import com.proofloop.repository.VerificationRunRepository;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
@RequiredArgsConstructor
@Slf4j
public class VerificationOrchestrator {

    private static final int MAX_CLAIM_LENGTH = 2000;
    private static final long RUN_TIMEOUT_SECONDS = 50L;

    private final VerificationRunRepository runRepository;
    private final SubClaimRepository subClaimRepository;
    private final ExecutionAttemptRepository attemptRepository;
    private final ClaimSourceRepository claimSourceRepository;
    private final RunEventRepository eventRepository;

    private final ClaimDecomposer claimDecomposer;
    private final DynamicDiscoveryService discoveryService;
    private final SelfHealingExecuteService executeService;
    private final EvidenceVerifier evidenceVerifier;
    private final RunEventService eventService;

    private final ExecutorService virtualExecutor = Executors.newVirtualThreadPerTaskExecutor();

    @PreDestroy
    void shutdownExecutor() {
        virtualExecutor.shutdownNow();
    }

    public UUID startVerification(String rawClaim) {
        String claim = rawClaim == null ? "" : rawClaim.trim();
        if (claim.isEmpty()) {
            throw new IllegalArgumentException("Claim text cannot be empty.");
        }
        if (claim.length() > MAX_CLAIM_LENGTH) {
            throw new IllegalArgumentException("Claim text must be " + MAX_CLAIM_LENGTH + " characters or fewer.");
        }

        VerificationRun run = new VerificationRun(claim);
        run.setRunStatus(RunStatus.RUNNING);
        run = runRepository.save(run);
        UUID runId = run.getId();

        eventService.emit(runId, RunEventType.RUN_STARTED, null, Map.of(
                "runId", runId.toString(),
                "claim", claim
        ));

        virtualExecutor.submit(() -> executeRun(runId, claim));
        return runId;
    }

    private void executeRun(UUID runId, String originalClaim) {
        AtomicBoolean produckConfigFailed = new AtomicBoolean(false);
        AtomicBoolean anyUnexpectedError = new AtomicBoolean(false);

        try {
            List<SubClaimDraft> drafts = claimDecomposer.decompose(originalClaim);
            VerificationRun runRef = runRepository.getReferenceById(runId);

            List<SubClaim> subClaims = new ArrayList<>();
            for (int i = 0; i < drafts.size(); i++) {
                SubClaimDraft d = drafts.get(i);
                SubClaim sc = new SubClaim(i + 1, d.text(), d.searchHint());
                sc.setRun(runRef);
                subClaims.add(subClaimRepository.save(sc));
            }

            runRef = runRepository.findById(runId).orElseThrow();
            runRef.setSubClaimCount(subClaims.size());
            runRepository.save(runRef);

            List splitItems = new ArrayList<>();
            for (SubClaim sc : subClaims) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("id", sc.getId().toString());
                item.put("order", sc.getClaimOrder());
                item.put("text", sc.getClaimText());
                item.put("searchHint", sc.getSearchHint());
                splitItems.add(item);
            }
            eventService.emit(runId, RunEventType.CLAIMS_SPLIT, null, Map.of(
                    "count", subClaims.size(),
                    "claims", splitItems
            ));

            List<CompletableFuture<Void>> futures = subClaims.stream()
                    .map(sc -> CompletableFuture.runAsync(
                            () -> processSubClaim(runId, sc.getId(), produckConfigFailed, anyUnexpectedError),
                            virtualExecutor
                    ))
                    .toList();

            try {
                CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new))
                        .get(RUN_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            } catch (TimeoutException te) {
                log.warn("Run {} exceeded {}s deadline; finalizing completed results", runId, RUN_TIMEOUT_SECONDS);
                anyUnexpectedError.set(true);
            }

            finalizeRun(runId, produckConfigFailed.get(), anyUnexpectedError.get());
        } catch (Exception e) {
            log.error("Run {} aborted unexpectedly: {}", runId, e.getMessage(), e);
            failRun(runId, e.getMessage());
        } finally {
            eventService.completeStream(runId);
        }
    }

    private void processSubClaim(
            UUID runId,
            UUID subClaimId,
            AtomicBoolean produckConfigFailed,
            AtomicBoolean anyUnexpectedError
    ) {
        try {
            SubClaim sc = subClaimRepository.findById(subClaimId).orElseThrow();
            sc.setStatus(SubClaimStatus.SEARCHING);
            sc = subClaimRepository.save(sc);

            DiscoveryResult discovery = discoveryService.discoverRoutes(runId, subClaimId, sc.getSearchHint());
            if (!discovery.ok()) {
                anyUnexpectedError.set(true);
                String errMsg = discovery.errorMessage() == null ? "Discovery failed" : discovery.errorMessage();
                markSubClaimDone(subClaimId, Verdict.UNVERIFIED, "API discovery error: " + errMsg, null, null);
                eventService.emit(runId, RunEventType.ERROR, subClaimId, Map.of(
                        "stage", "DISCOVER",
                        "message", errMsg
                ));
                return;
            }

            if (discovery.skippedConnectProvider() != null) {
                updateConnectInfo(subClaimId, discovery.skippedConnectProvider(), discovery.skippedConnectUrl());
                Map<String, Object> authPayload = new LinkedHashMap<>();
                authPayload.put("providerId", discovery.skippedConnectProvider());
                authPayload.put("connectUrl", discovery.skippedConnectUrl());
                eventService.emit(runId, RunEventType.AUTH_SKIPPED, subClaimId, authPayload);
            }

            List<DiscoveredRoute> routes = discovery.usableRoutes();
            if (!routes.isEmpty()) {
                List routeSummaries = routes.stream().map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("providerId", r.providerId());
                    m.put("routeId", r.routeId());
                    m.put("authStatus", r.authStatus());
                    String q = r.learnedQuirks();
                    m.put("hasQuirks", q != null && !q.isBlank() && !"[]".equals(q.trim()));
                    return m;
                }).toList();
                eventService.emit(runId, RunEventType.ROUTE_FOUND, subClaimId, Map.of(
                        "routes", routeSummaries,
                        "latencyMs", discovery.latencyMs()
                ));
            } else {
                String msg = discovery.skippedConnectProvider() != null
                        ? "Matching provider '" + discovery.skippedConnectProvider() + "' requires connecting first."
                        : "No usable API routes matched '" + sc.getSearchHint() + "'.";
                markSubClaimDone(subClaimId, Verdict.UNVERIFIED, msg,
                        discovery.skippedConnectProvider(), discovery.skippedConnectUrl());
                emitVerdictEvent(runId, sc, Verdict.UNVERIFIED, msg, List.of(), List.of(), 0,
                        discovery.skippedConnectProvider(), discovery.skippedConnectUrl(), 0);
                return;
            }

            sc = subClaimRepository.findById(subClaimId).orElseThrow();
            sc.setStatus(SubClaimStatus.EXECUTING);
            subClaimRepository.save(sc);

            ExecuteResult execResult = executeService.executeWithFallback(
                    runId,
                    subClaimId,
                    sc.getClaimText(),
                    routes,
                    (eventType, scId, payload) -> eventService.emit(runId, eventType, scId, payload)
            );

            if (execResult.connectProvider() != null) {
                updateConnectInfo(subClaimId, execResult.connectProvider(), execResult.connectUrl());
            }

            sc = subClaimRepository.findById(subClaimId).orElseThrow();
            sc.setStatus(SubClaimStatus.JUDGING);
            subClaimRepository.save(sc);

            SubClaimJudgment judgment = evidenceVerifier.verify(subClaimId, sc.getClaimText(), execResult);
            markSubClaimDone(subClaimId, judgment.verdict(), judgment.reason(), null, null);

            emitVerdictEvent(
                    runId,
                    sc,
                    judgment.verdict(),
                    judgment.reason(),
                    execResult.providerIdsUsed(),
                    judgment.citedUrls(),
                    judgment.droppedHallucinatedUrls(),
                    execResult.connectProvider(),
                    execResult.connectUrl(),
                    execResult.healedCount()
            );
        } catch (Exception e) {
            anyUnexpectedError.set(true);
            log.warn("Sub-claim {} failed: {}", subClaimId, e.getMessage());
            markSubClaimDone(subClaimId, Verdict.UNVERIFIED, "Check interrupted: " + e.getMessage(), null, null);
            eventService.emit(runId, RunEventType.ERROR, subClaimId, Map.of(
                    "stage", "SUBCLAIM",
                    "message", e.getMessage() == null ? "Unexpected error" : e.getMessage()
            ));
        }
    }

    private void finalizeRun(UUID runId, boolean produckConfigFailed, boolean anyUnexpectedError) {
        List<SubClaim> subClaims = subClaimRepository.findByRunIdOrderByClaimOrderAsc(runId);
        int verified = 0, refuted = 0, partial = 0, unverified = 0;

        for (SubClaim sc : subClaims) {
            if (sc.getStatus() != SubClaimStatus.DONE) {
                sc.setStatus(SubClaimStatus.DONE);
                sc.setVerdict(Verdict.UNVERIFIED);
                sc.setReason("Timed out waiting for live API response.");
                subClaimRepository.save(sc);
            }
            Verdict v = sc.getVerdict() == null ? Verdict.UNVERIFIED : sc.getVerdict();
            switch (v) {
                case VERIFIED -> verified++;
                case REFUTED -> refuted++;
                case PARTIAL -> partial++;
                case UNVERIFIED -> unverified++;
            }
        }

        Verdict overall = computeOverallVerdict(subClaims.size(), verified, refuted, partial, unverified);
        int apisCalled = attemptRepository.countByRunIdAndStepTypeNot(runId, AttemptStepType.DISCOVER);
        int retriesHealed = attemptRepository.countByRunIdAndStepTypeAndOutcome(
                runId, AttemptStepType.RETRY_FIX, AttemptOutcome.SUCCESS);

        String summary = String.format(
                "Checked %d statement(s) across %d live API call(s): %d verified, %d partial, %d refuted, %d unverified%s.",
                subClaims.size(), apisCalled, verified, partial, refuted, unverified,
                retriesHealed > 0 ? " (" + retriesHealed + " self-healed retry)" : ""
        );

        RunStatus status = produckConfigFailed
                ? RunStatus.FAILED
                : (anyUnexpectedError ? RunStatus.PARTIAL_FAIL : RunStatus.COMPLETED);

        VerificationRun run = runRepository.findById(runId).orElseThrow();
        run.setRunStatus(status);
        run.setOverallVerdict(overall);
        run.setSummaryText(summary);
        run.setApisCalledCount(apisCalled);
        run.setRetriesHealedCount(retriesHealed);
        if (produckConfigFailed) {
            run.setErrorMessage("Produck MCP authentication failed. Check PRODUCK_API_KEY.");
        }
        run.setCompletedAt(Instant.now());
        runRepository.save(run);

        Map<String, Object> completePayload = new LinkedHashMap<>();
        completePayload.put("runStatus", status.name());
        completePayload.put("overallVerdict", overall.name());
        completePayload.put("summaryText", summary);
        completePayload.put("apisCalledCount", apisCalled);
        completePayload.put("retriesHealedCount", retriesHealed);
        eventService.emit(runId, RunEventType.RUN_COMPLETE, null, completePayload);
    }

    private void failRun(UUID runId, String errorMsg) {
        VerificationRun run = runRepository.findById(runId).orElse(null);
        if (run != null) {
            run.setRunStatus(RunStatus.FAILED);
            run.setOverallVerdict(Verdict.UNVERIFIED);
            run.setErrorMessage(errorMsg);
            run.setCompletedAt(Instant.now());
            runRepository.save(run);
        }
        eventService.emit(runId, RunEventType.ERROR, null, Map.of(
                "stage", "RUN",
                "message", errorMsg == null ? "Run failed unexpectedly" : errorMsg
        ));
    }

    private Verdict computeOverallVerdict(int total, int verified, int refuted, int partial, int unverified) {
        if (total == 0 || unverified == total) return Verdict.UNVERIFIED;
        if (verified == total) return Verdict.VERIFIED;
        if (refuted == total) return Verdict.REFUTED;
        return Verdict.PARTIAL;
    }

    private void updateConnectInfo(UUID subClaimId, String provider, String connectUrl) {
        SubClaim sc = subClaimRepository.findById(subClaimId).orElse(null);
        if (sc == null || sc.getConnectProvider() != null) return;
        sc.setConnectProvider(provider);
        sc.setConnectUrl(connectUrl);
        subClaimRepository.save(sc);
    }

    private void markSubClaimDone(UUID subClaimId, Verdict verdict, String reason, String connectProvider, String connectUrl) {
        SubClaim sc = subClaimRepository.findById(subClaimId).orElse(null);
        if (sc == null) return;
        sc.setStatus(SubClaimStatus.DONE);
        sc.setVerdict(verdict);
        sc.setReason(reason);
        if (sc.getConnectProvider() == null && connectProvider != null) {
            sc.setConnectProvider(connectProvider);
            sc.setConnectUrl(connectUrl);
        }
        subClaimRepository.save(sc);
    }

    private void emitVerdictEvent(
            UUID runId,
            SubClaim sc,
            Verdict verdict,
            String reason,
            List<String> providers,
            List<String> citedUrls,
            int droppedUrls,
            String connectProvider,
            String connectUrl,
            int healedCount
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("order", sc.getClaimOrder());
        payload.put("text", sc.getClaimText());
        payload.put("verdict", verdict.name());
        payload.put("reason", reason);
        payload.put("providers", providers);
        payload.put("citedUrls", citedUrls);
        payload.put("droppedUrls", droppedUrls);
        payload.put("connectProvider", connectProvider);
        payload.put("connectUrl", connectUrl);
        payload.put("healedCount", healedCount);
        eventService.emit(runId, RunEventType.SUBCLAIM_VERDICT, sc.getId(), payload);
    }

    @Transactional(readOnly = true)
    public List<RunSummaryResponse> listRecentRuns() {
        return runRepository.findTop10ByOrderByCreatedAtDesc().stream()
                .map(this::toSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public RunDetailResponse getRunDetails(UUID runId) {
        VerificationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new NoSuchElementException("Run not found: " + runId));

        List<RunDetailResponse.SubClaimView> subClaimViews = subClaimRepository
                .findByRunIdOrderByClaimOrderAsc(runId).stream()
                .map(sc -> {
                    List<RunDetailResponse.SourceView> sources = claimSourceRepository
                            .findBySubClaimId(sc.getId()).stream()
                            .map(src -> new RunDetailResponse.SourceView(
                                    src.getUrl(),
                                    src.getProviderId(),
                                    src.isCited()
                            ))
                            .toList();
                    return new RunDetailResponse.SubClaimView(
                            sc.getId(),
                            sc.getClaimOrder(),
                            sc.getClaimText(),
                            sc.getSearchHint(),
                            sc.getStatus(),
                            sc.getVerdict(),
                            sc.getReason(),
                            sc.getConnectProvider(),
                            sc.getConnectUrl(),
                            sources
                    );
                })
                .toList();

        List<RunDetailResponse.AttemptView> attemptViews = attemptRepository
                .findByRunIdOrderByCreatedAtAsc(runId).stream()
                .map(a -> new RunDetailResponse.AttemptView(
                        a.getId(),
                        a.getSubClaim().getId(),
                        a.getStepType(),
                        a.getAttemptNo(),
                        a.getProviderId(),
                        a.getRouteId(),
                        a.getAuthStatus(),
                        a.getLearnedQuirks(),
                        a.getSanitizedParams(),
                        a.getHttpStatus(),
                        a.getOutcome(),
                        a.getFixDiff(),
                        a.getLatencyMs(),
                        a.getCreatedAt()
                ))
                .toList();

        List<RunDetailResponse.EventView> eventViews = eventRepository
                .findByRunIdOrderBySeqNoAsc(runId).stream()
                .map(ev -> new RunDetailResponse.EventView(
                        ev.getSeqNo(),
                        ev.getEventType(),
                        ev.getSubClaim() != null ? ev.getSubClaim().getId() : null,
                        ev.getPayloadJson(),
                        ev.getCreatedAt()
                ))
                .toList();

        return new RunDetailResponse(toSummary(run), subClaimViews, attemptViews, eventViews);
    }

    private RunSummaryResponse toSummary(VerificationRun run) {
        return new RunSummaryResponse(
                run.getId(),
                run.getOriginalClaim(),
                run.getRunStatus(),
                run.getOverallVerdict(),
                run.getSummaryText(),
                run.getSubClaimCount(),
                run.getApisCalledCount(),
                run.getRetriesHealedCount(),
                run.getErrorMessage(),
                run.getCreatedAt(),
                run.getCompletedAt()
        );
    }
}