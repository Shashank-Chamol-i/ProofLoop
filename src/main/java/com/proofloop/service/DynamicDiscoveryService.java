package com.proofloop.service;

import com.proofloop.client.GroqClient;
import com.proofloop.client.ProduckMcpClient;
import com.proofloop.dto.DiscoveredRoute;
import com.proofloop.dto.DiscoveryResult;
import com.proofloop.model.ExecutionAttempt;
import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import com.proofloop.repository.ExecutionAttemptRepository;
import com.proofloop.repository.SubClaimRepository;
import com.proofloop.repository.VerificationRunRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class DynamicDiscoveryService {

    private static final int MAX_EXCERPT_CHARS = 5500;

    private static final String RELEVANCE_SYSTEM_PROMPT = """
            You are a strict API Route Relevance Guard.
            Given a factual search hint and a list of candidate API routes, keep ONLY the routeIds that can GENUINELY provide evidence for that exact query.
            Return ONLY JSON in this exact format:
            {
              "relevant_route_ids": ["routeId1", "routeId2"]
            }
            Rules:
            - Reject clearly mismatched domains:
              * Do NOT keep weather APIs (e.g. nws) for Slack, CRM, HubSpot, or company news.
              * Do NOT keep vulnerability databases (e.g. osv) for Reddit posts, tweets, or general discussion claims.
              * Do NOT keep crypto APIs (e.g. coingecko) for stock/equity earnings or unrelated company rumors.
            - If NO candidate route genuinely matches, return {"relevant_route_ids": []}.
            """;

    private final ProduckMcpClient produckClient;
    private final GroqClient groqClient;
    private final VerificationRunRepository runRepository;
    private final SubClaimRepository subClaimRepository;
    private final ExecutionAttemptRepository attemptRepository;
    private final ObjectMapper objectMapper;

    public DiscoveryResult discoverRoutes(UUID runId, UUID subClaimId, String searchHint) {
        String hintLiteral = objectMapper.writeValueAsString(searchHint);
        String js = """
                async () => {
                  const HINT = %s;
                  const pRes = await produck.search(HINT, { limit: 5 });
                  const providers = pRes?.providers ?? (Array.isArray(pRes) ? pRes : []);
                  const usable = [];
                  let skippedAuth = null;

                  for (const p of providers) {
                    const pid = p?.id ?? p?.provider ?? p?.provider_id;
                    if (!pid) continue;
                    const rRes = await produck.search(HINT, { provider: pid, limit: 3 });
                    const candidates = rRes?.candidates ?? (Array.isArray(rRes) ? rRes : []);

                    for (const c of candidates) {
                        const status = String(
                            c?.auth_status ?? c?.authStatus ?? 'public'
                        ).toLowerCase();

                        const routeId = c?.routeId ?? c?.route_id;

                        if (!routeId) continue;

                        if (status === 'connect_required') {
                            if (!skippedAuth) {
                                skippedAuth = {
                                    providerId: pid,
                                    connectUrl: c?.connect_url ?? c?.connectUrl ?? null
                                };
                            }
                            continue;
                        }

                        let detail = null;
                        try {
                            detail = await produck.getRoute(routeId);
                        } catch (e) {
                            detail = null;
                        }

                        const routePath = String(
                            detail?.path ??
                            detail?.card?.path ??
                            c?.path ??
                            ''
                        ).toLowerCase();

                        if (/\\/(ping|health|healthz|status)(\\/|$)/.test(routePath)) {
                            continue;
                        }

                        usable.push({
                            providerId: pid,
                            routeId,
                            authPolicy: c?.auth_policy ?? c?.authPolicy ?? null,
                            authStatus: status,
                            method:
                                detail?.method ??
                                detail?.card?.method ??
                                c?.method ??
                                null,
                            path:
                                detail?.path ??
                                detail?.card?.path ??
                                c?.path ??
                                null,
                            cardSummary:
                                detail?.card?.summary ??
                                detail?.card?.description ??
                                c?.summary ??
                                '',
                            schema:
                                detail?.schema ??
                                detail?.parameters ??
                                detail?.input_schema ??
                                detail?.card?.schema ??
                                null,
                            learnedQuirks:
                                detail?.learned_quirks ??
                                detail?.learnedQuirks ??
                                null,
                            connectUrl: null
                        });

                        // Keep only the first best non-health route per provider.
                        // Backups should use different APIs.
                        break;
                    }

                    if (usable.length >= 3) {
                        break;
                    }
                  }

                  return { hint: HINT, usable, skippedAuth };
                }
                """.formatted(hintLiteral);

        ProduckMcpClient.McpToolResult mcp = produckClient.callSearch(js);
        List<DiscoveredRoute> routes = new ArrayList<>();
        String skippedProvider = null;
        String skippedConnectUrl = null;
        AttemptOutcome outcome = AttemptOutcome.SUCCESS;

        if (!mcp.ok()) {
            outcome = (mcp.httpStatus() == 401 || mcp.httpStatus() == 403)
                    ? AttemptOutcome.AUTH_REQUIRED
                    : AttemptOutcome.PROVIDER_ERROR;
            saveAttempt(runId, subClaimId, null, null, null, null, searchHint, mcp.payload(),
                    mcp.httpStatus(), outcome, mcp.latencyMs());
            return new DiscoveryResult(false, List.of(), null, null, mcp.httpStatus(), mcp.latencyMs(), mcp.errorMessage());
        }

        try {
            JsonNode rawRoot = objectMapper.readTree(mcp.payload());
            JsonNode root = unwrapResult(rawRoot);
            JsonNode skipped = root.path("skippedAuth");

            if (skipped.isObject()) {
                skippedProvider = textOrNull(skipped.path("providerId"));
                skippedConnectUrl = textOrNull(skipped.path("connectUrl"));
            }

            JsonNode usableNode = root.path("usable");
            if (usableNode.isArray()) {
                for (JsonNode n : usableNode) {
                    routes.add(new DiscoveredRoute(
                            textOrNull(n.path("providerId")),
                            textOrNull(n.path("routeId")),
                            textOrNull(n.path("authPolicy")),
                            textOrNull(n.path("authStatus")),
                            textOrNull(n.path("method")),
                            textOrNull(n.path("path")),
                            textOrNull(n.path("cardSummary")),
                            compactJsonOrNull(n.path("schema"), 2600),
                            compactJsonOrNull(n.path("learnedQuirks"), 1200),
                            textOrNull(n.path("connectUrl"))
                    ));
                }
            }
        } catch (Exception e) {
            log.warn("Failed parsing discovery payload for subClaim={}: {}", subClaimId, e.getMessage());
            outcome = AttemptOutcome.PROVIDER_ERROR;
            saveAttempt(runId, subClaimId, null, null, null, null, searchHint, mcp.payload(),
                    mcp.httpStatus(), outcome, mcp.latencyMs());
            return new DiscoveryResult(false, List.of(), skippedProvider, skippedConnectUrl,
                    mcp.httpStatus(), mcp.latencyMs(), "Invalid discovery response JSON");
        }

        // Route Relevance Guard: drop mismatched fallback APIs before calling execute
        if (!routes.isEmpty()) {
            List<DiscoveredRoute> filtered = filterRelevantRoutes(searchHint, routes);
            if (filtered.size() < routes.size()) {
                log.info("Relevance Guard filtered routes for '{}': {} -> {}",
                        searchHint, routes.size(), filtered.size());
            }
            routes = filtered;
        }

        if (routes.isEmpty()) {
            outcome = (skippedProvider != null) ? AttemptOutcome.AUTH_REQUIRED : AttemptOutcome.EMPTY_RESULT;
        }

        DiscoveredRoute top = routes.isEmpty() ? null : routes.get(0);
        saveAttempt(
                runId,
                subClaimId,
                top != null ? top.providerId() : skippedProvider,
                top != null ? top.routeId() : null,
                top != null ? top.authStatus() : (skippedProvider != null ? "connect_required" : null),
                top != null ? top.learnedQuirks() : null,
                searchHint,
                mcp.payload(),
                mcp.httpStatus(),
                outcome,
                mcp.latencyMs()
        );

        return new DiscoveryResult(true, routes, skippedProvider, skippedConnectUrl,
                mcp.httpStatus(), mcp.latencyMs(), null);
    }

    private List<DiscoveredRoute> filterRelevantRoutes(String searchHint, List<DiscoveredRoute> candidates) {
        StringBuilder userPrompt = new StringBuilder();
        userPrompt.append("Search hint: ").append(searchHint).append("\n\nCandidate routes:\n");
        for (DiscoveredRoute r : candidates) {
            userPrompt.append("- routeId: ").append(r.routeId())
                    .append(" | provider: ").append(r.providerId())
                    .append(" | summary: ").append(truncate(r.cardSummary(), 220))
                    .append("\n");
        }

        try {
            JsonNode res = groqClient.completeJson(RELEVANCE_SYSTEM_PROMPT, userPrompt.toString());
            JsonNode arr = res.path("relevant_route_ids");
            if (!arr.isArray()) {
                return candidates;
            }
            Set<String> allowed = new HashSet<>();
            for (JsonNode item : arr) {
                if (item.isString() && !item.asString().isBlank()) {
                    allowed.add(item.asString().trim());
                }
            }
            List<DiscoveredRoute> kept = new ArrayList<>();
            for (DiscoveredRoute r : candidates) {
                if (r.routeId() != null && allowed.contains(r.routeId())) {
                    kept.add(r);
                }
            }
            return kept;
        } catch (Exception e) {
            log.warn("Relevance guard failed for '{}', keeping original candidates: {}", searchHint, e.getMessage());
            return candidates;
        }
    }

    private void saveAttempt(
            UUID runId,
            UUID subClaimId,
            String providerId,
            String routeId,
            String authStatus,
            String learnedQuirks,
            String searchHint,
            String rawPayload,
            int httpStatus,
            AttemptOutcome outcome,
            int latencyMs
    ) {
        ExecutionAttempt attempt = new ExecutionAttempt();
        attempt.setRun(runRepository.getReferenceById(runId));
        attempt.setSubClaim(subClaimRepository.getReferenceById(subClaimId));
        attempt.setStepType(AttemptStepType.DISCOVER);
        attempt.setAttemptNo(1);
        attempt.setProviderId(providerId);
        attempt.setRouteId(routeId);
        attempt.setAuthStatus(authStatus);
        attempt.setLearnedQuirks(learnedQuirks);
        attempt.setSanitizedParams("{\"search_hint\":" + objectMapper.writeValueAsString(searchHint) + "}");
        attempt.setResponseExcerpt(truncate(rawPayload, MAX_EXCERPT_CHARS));
        attempt.setHttpStatus(httpStatus);
        attempt.setOutcome(outcome);
        attempt.setLatencyMs(latencyMs);
        attemptRepository.save(attempt);
    }

    private String textOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        return node.isString() ? node.asString() : node.toString();
    }

    private String compactJsonOrNull(JsonNode node, int maxLen) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        String raw = node.isString() ? node.asString() : node.toString();
        return raw.isBlank() ? null : truncate(raw, maxLen);
    }

    private String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max) + "...[truncated]";
    }

    private JsonNode unwrapResult(JsonNode root) {
        if (root.has("usable")) return root;
        JsonNode result = root.path("result");
        return result.isObject() ? result : root;
    }
}