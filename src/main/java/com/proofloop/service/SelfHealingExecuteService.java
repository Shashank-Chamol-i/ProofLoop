package com.proofloop.service;

import com.proofloop.client.GroqClient;
import com.proofloop.client.ProduckMcpClient;
import com.proofloop.dto.DiscoveredRoute;
import com.proofloop.dto.ExecuteRequestParams;
import com.proofloop.dto.ExecuteResult;
import com.proofloop.model.ClaimSource;
import com.proofloop.model.ExecutionAttempt;
import com.proofloop.model.SubClaim;
import com.proofloop.model.enums.AttemptOutcome;
import com.proofloop.model.enums.AttemptStepType;
import com.proofloop.model.enums.RunEventType;
import com.proofloop.repository.ClaimSourceRepository;
import com.proofloop.repository.ExecutionAttemptRepository;
import com.proofloop.repository.SubClaimRepository;
import com.proofloop.repository.VerificationRunRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class SelfHealingExecuteService {

    private static final int MAX_EXCERPT_CHARS = 5500;
    private static final int MAX_URL_LEN = 2048;
    private static final int MAX_ROUTES_PER_CLAIM = 2;      // 1 primary + 1 backup
    private static final int MAX_PRIMARY_ATTEMPTS = 3;      // 1 initial + 2 same-route fixes

    private static final Pattern URL_PATTERN = Pattern.compile("https?://[^\\s\"'<>\\]\\)]+");
    private static final Pattern SENSITIVE_KEY_PATTERN =
            Pattern.compile("(?i).*(api[-_]?key|token|secret|password|authorization|cookie).*");
    private static final Pattern STATUS_CODE_PATTERN = Pattern.compile("\\b(400|401|403|404|422|429|500|502|503|504)\\b");

    private static final String PARAM_SYSTEM_PROMPT = """
            You produce JSON arguments for ONE external API route to help verify a factual statement.
            Return ONLY JSON in this exact format:
            {
              "path_params": {},
              "query": {},
              "body": null
            }
            Rules:
            - Follow the provided route schema and learned_quirks closely (date formats, casing, required fields).
            - Omit unused sections or leave them empty. NEVER include auth headers, API keys, or JavaScript code.
            - If repairing a failed call or preflight_failed error, specifically fix every missing/invalid field reported.
            - NEVER invent placeholder names (like "example-software") or substitute unrelated assets (like "bitcoin" for a company stock) when the statement does not name a specific ticker, repo, or package. If a required identifier is absent, leave it empty rather than guessing.
            """;

    private final ProduckMcpClient produckClient;
    private final GroqClient groqClient;
    private final VerificationRunRepository runRepository;
    private final SubClaimRepository subClaimRepository;
    private final ExecutionAttemptRepository attemptRepository;
    private final ClaimSourceRepository claimSourceRepository;
    private final ObjectMapper objectMapper;

    @FunctionalInterface
    public interface StepListener {
        void onStep(RunEventType eventType, UUID subClaimId, Map<String, Object> payload);
    }

    public ExecuteResult executeWithFallback(
            UUID runId,
            UUID subClaimId,
            String claimText,
            List<DiscoveredRoute> candidateRoutes,
            StepListener listener
    ) {
        StepListener emit = listener != null ? listener : (t, id, p) -> {};
        List<String> providersUsed = new ArrayList<>();
        List<String> excerpts = new ArrayList<>();
        LinkedHashSet<String> allUrls = new LinkedHashSet<>();

        String connectProvider = null;
        String connectUrl = null;
        String lastError = "No callable routes discovered";
        int healedCount = 0;
        int attemptNo = 0;

        int routesToTry = Math.min(candidateRoutes.size(), MAX_ROUTES_PER_CLAIM);
        for (int routeIdx = 0; routeIdx < routesToTry; routeIdx++) {
            DiscoveredRoute route = candidateRoutes.get(routeIdx);
            if (route.routeId() == null || route.routeId().isBlank()) continue;

            if (routeIdx > 0) {
                emit.onStep(RunEventType.FALLBACK_SWITCH, subClaimId, Map.of(
                        "providerId", safeStr(route.providerId()),
                        "routeId", route.routeId(),
                        "reason", truncate(lastError, 200)
                ));
            }

            ExecuteRequestParams params = buildParamsWithGroq(claimText, route, null, null);
            if (params == null) {
                lastError = "Could not construct parameters for route " + route.routeId();
                continue;
            }

            int maxAttemptsHere = (routeIdx == 0) ? MAX_PRIMARY_ATTEMPTS : 1;
            ExecuteRequestParams previousParams = null;

            for (int tryIdx = 0; tryIdx < maxAttemptsHere; tryIdx++) {
                attemptNo++;
                AttemptStepType stepType = (routeIdx > 0)
                        ? AttemptStepType.FALLBACK
                        : (tryIdx == 0 ? AttemptStepType.EXECUTE : AttemptStepType.RETRY_FIX);

                String diffSummary = (previousParams != null) ? buildShallowDiff(previousParams, params) : null;
                CallSnapshot snap = invokeFixedExecuteTemplate(route.routeId(), params);

                AttemptOutcome outcome = classifyOutcome(snap);
                String fullPayload = snap.payload() == null ? "" : snap.payload();
                String excerpt = truncate(fullPayload, MAX_EXCERPT_CHARS);
                String sanitizedParamsJson = serializeSanitizedParams(route.routeId(), params);

                ExecutionAttempt saved = saveAttempt(
                        runId, subClaimId, stepType, attemptNo, route,
                        sanitizedParamsJson, excerpt, snap.httpStatus(), outcome, diffSummary, snap.latencyMs()
                );

                if (outcome == AttemptOutcome.SUCCESS) {
                    List<String> extracted = extractAndPersistUrls(subClaimId, saved, route.providerId(), fullPayload);
                    allUrls.addAll(extracted);
                    providersUsed.add(safeStr(route.providerId()));
                    excerpts.add(excerpt);

                    if (stepType == AttemptStepType.RETRY_FIX) {
                        healedCount++;
                    }
                    emit.onStep(RunEventType.EXEC_OK, subClaimId, Map.of(
                            "providerId", safeStr(route.providerId()),
                            "routeId", route.routeId(),
                            "stepType", stepType.name(),
                            "httpStatus", snap.httpStatus() != null ? snap.httpStatus() : 200,
                            "urlsFound", extracted.size(),
                            "latencyMs", snap.latencyMs()
                    ));
                    return new ExecuteResult(true, providersUsed, excerpts, new ArrayList<>(allUrls),
                            connectProvider, connectUrl, healedCount, null);
                }

                lastError = safeStr(snap.errorMessage(), "HTTP " + snap.httpStatus());

                if (outcome == AttemptOutcome.AUTH_REQUIRED) {
                    if (connectProvider == null) {
                        connectProvider = route.providerId();
                        connectUrl = snap.connectUrl() != null ? snap.connectUrl() : route.connectUrl();
                    }
                    emit.onStep(RunEventType.AUTH_SKIPPED, subClaimId, Map.of(
                            "providerId", safeStr(route.providerId()),
                            "routeId", route.routeId(),
                            "connectUrl", safeStr(connectUrl)
                    ));
                    break; // Never retry auth failures on the same route
                }

                if (outcome == AttemptOutcome.BAD_PARAMS_4XX && (tryIdx + 1 < maxAttemptsHere)) {
                    String repairHint = formatPreflightErrorForPrompt(lastError);
                    ExecuteRequestParams repaired = buildParamsWithGroq(claimText, route, params, repairHint);
                    if (repaired == null) break;
                    String previewDiff = buildShallowDiff(params, repaired);
                    emit.onStep(RunEventType.RETRY_DIFF, subClaimId, Map.of(
                            "providerId", safeStr(route.providerId()),
                            "routeId", route.routeId(),
                            "httpStatus", snap.httpStatus() != null ? snap.httpStatus() : 400,
                            "diff", truncate(previewDiff, 350)
                    ));
                    previousParams = params;
                    params = repaired;
                    continue;
                }

                // PROVIDER_ERROR, TIMEOUT, EMPTY_RESULT, or retries exhausted → move to backup route
                break;
            }
        }

        return new ExecuteResult(false, providersUsed, excerpts, new ArrayList<>(allUrls),
                connectProvider, connectUrl, healedCount, lastError);
    }

    private ExecuteRequestParams buildParamsWithGroq(
            String claimText,
            DiscoveredRoute route,
            ExecuteRequestParams failedParams,
            String errorText
    ) {
        StringBuilder userPrompt = new StringBuilder();
        userPrompt.append("Statement to check: ").append(claimText).append("\n");
        userPrompt.append("Provider: ").append(safeStr(route.providerId())).append("\n");
        userPrompt.append("Route ID: ").append(route.routeId()).append("\n");
        userPrompt.append("Method/Path: ").append(safeStr(route.method())).append(" ").append(safeStr(route.path())).append("\n");
        userPrompt.append("Summary: ").append(safeStr(route.cardSummary())).append("\n");
        userPrompt.append("Schema: ").append(safeStr(route.schemaJson(), "{}")).append("\n");
        userPrompt.append("Learned quirks: ").append(safeStr(route.learnedQuirks(), "none")).append("\n");

        if (failedParams != null && errorText != null) {
            userPrompt.append("\nPREVIOUS FAILED PARAMS: ").append(objectMapper.writeValueAsString(failedParams)).append("\n");
            userPrompt.append("VALIDATION / ERROR DETAILS: ").append(truncate(errorText, 1200)).append("\n");
            userPrompt.append("Fix every missing or invalid field and return the corrected JSON.\n");
        }

        try {
            JsonNode node = groqClient.completeJson(PARAM_SYSTEM_PROMPT, userPrompt.toString());
            return objectMapper.treeToValue(node, ExecuteRequestParams.class);
        } catch (Exception e) {
            log.warn("Failed generating params via Groq for route {}: {}", route.routeId(), e.getMessage());
            return null;
        }
    }

    private String formatPreflightErrorForPrompt(String rawError) {
        if (rawError == null || rawError.isBlank()) return "Bad parameters";
        try {
            JsonNode node = objectMapper.readTree(rawError);
            if ("preflight_failed".equalsIgnoreCase(node.path("error").asString("")) && node.path("errors").isArray()) {
                List<String> lines = new ArrayList<>();
                lines.add("Produck preflight_failed — fix these exact field errors:");
                for (JsonNode err : node.path("errors")) {
                    String field = err.path("field").asString("unknown");
                    String problem = err.path("problem").asString("invalid");
                    String expected = err.path("expected").asString("");
                    lines.add("- " + field + ": " + problem + (expected.isBlank() ? "" : " (expected " + expected + ")"));
                }
                return String.join("\n", lines);
            }
        } catch (Exception ignored) {
            // Fall back to raw text
        }
        return rawError;
    }

    private CallSnapshot invokeFixedExecuteTemplate(String routeId, ExecuteRequestParams params) {
        Map<String, Object> callArgs = new LinkedHashMap<>();
        callArgs.put("route_id", routeId);
        if (params.pathParams() != null && !params.pathParams().isEmpty()) {
            callArgs.put("path_params", params.pathParams());
        }
        if (params.query() != null && !params.query().isEmpty()) {
            callArgs.put("query", params.query());
        }
        if (params.body() != null) {
            callArgs.put("body", params.body());
        }

        String argsLiteral = objectMapper.writeValueAsString(callArgs);
        String js = """
                async () => {
                  const CALL_ARGS = %s;
                  try {
                    const res = await produck.call(CALL_ARGS);
                    const status = Number(res?.status ?? res?.statusCode ?? res?.http_status ?? 200);
                    const connectUrl = res?.connect_url ?? res?.connectUrl ?? res?.body?.connect_url ?? res?.data?.connect_url ?? null;
                    const failed = res?.ok === false || res?.error != null || (Number.isFinite(status) && status >= 400);
                    return failed
                      ? { ok: false, status: Number.isFinite(status) ? status : 400, connectUrl, error: res }
                      : { ok: true, status: Number.isFinite(status) ? status : 200, data: res };
                  } catch (err) {
                    const status = Number(err?.status ?? err?.statusCode ?? err?.response?.status ?? 0) || null;
                    const connectUrl = err?.connect_url ?? err?.connectUrl ?? err?.data?.connect_url ?? err?.response?.data?.connect_url ?? null;
                    const details = err?.data ?? err?.response?.data ?? err?.body ?? err?.message ?? String(err);
                    return { ok: false, status, connectUrl, error: details };
                  }
                }
                """.formatted(argsLiteral);

        ProduckMcpClient.McpToolResult mcp;
        try {
            mcp = produckClient.callExecute(js);
        } catch (RuntimeException e) {
            boolean timedOut = e.getMessage() != null && e.getMessage().toLowerCase().contains("timed out");
            return new CallSnapshot(false, null, null, null, e.getMessage(), 0, timedOut);
        }

        if (!mcp.ok()) {
            Integer guessed = extractStatusCode(mcp.errorMessage());
            return new CallSnapshot(false, guessed != null ? guessed : mcp.httpStatus(), null,
                    mcp.payload(), mcp.errorMessage(), mcp.latencyMs(), false);
        }

        try {
            JsonNode rawWrapper = objectMapper.readTree(mcp.payload());
            JsonNode wrapper = unwrapResult(rawWrapper);
            boolean ok = wrapper.path("ok").asBoolean(false);

            Integer status = wrapper.path("status").isNumber() ? wrapper.path("status").asInt() : 200;
            String connectUrl = wrapper.path("connectUrl").isString() ? wrapper.path("connectUrl").asString() : null;
            if (ok) {
                JsonNode dataNode = wrapper.path("data");
                String dataText = (dataNode.isMissingNode() || dataNode.isNull()) ? "" : dataNode.toString();
                if (dataText.contains("\"preflight_failed\"")) {
                    return new CallSnapshot(false, 400, null, dataText, dataText, mcp.latencyMs(), false);
                }
                return new CallSnapshot(true, status, null, dataText, null, mcp.latencyMs(), false);
            }
            String errText = wrapper.path("error").toString();
            if (errText.contains("\"preflight_failed\"")) {
                status = 400;
            }
            return new CallSnapshot(false, status, connectUrl, errText, errText, mcp.latencyMs(), false);
        } catch (Exception e) {
            return new CallSnapshot(true, 200, null, mcp.payload(), null, mcp.latencyMs(), false);
        }
    }

    private AttemptOutcome classifyOutcome(CallSnapshot snap) {
        if (snap.timedOut()) return AttemptOutcome.TIMEOUT;
        if (snap.ok()) {
            String body = snap.payload() == null ? "" : snap.payload().trim();
            return (body.isEmpty() || "{}".equals(body) || "[]".equals(body) || "null".equals(body))
                    ? AttemptOutcome.EMPTY_RESULT
                    : AttemptOutcome.SUCCESS;
        }
        String err = safeStr(snap.errorMessage()).toLowerCase();
        Integer st = snap.httpStatus();
        if (snap.connectUrl() != null || Integer.valueOf(401).equals(st) || err.contains("connect_required")) {
            return AttemptOutcome.AUTH_REQUIRED;
        }
        if (err.contains("preflight_failed")
                || Integer.valueOf(400).equals(st)
                || Integer.valueOf(404).equals(st)
                || Integer.valueOf(422).equals(st)) {
            return AttemptOutcome.BAD_PARAMS_4XX;
        }
        if (err.contains("timed out") || err.contains("timeout")) {
            return AttemptOutcome.TIMEOUT;
        }
        return AttemptOutcome.PROVIDER_ERROR;
    }

    private List<String> extractAndPersistUrls(UUID subClaimId, ExecutionAttempt attempt, String providerId, String fullPayload) {
        LinkedHashSet<String> found = extractUrls(fullPayload);
        if (found.isEmpty()) return List.of();

        SubClaim subClaimRef = subClaimRepository.getReferenceById(subClaimId);
        List<ClaimSource> toSave = new ArrayList<>();
        String safeProvider = (providerId == null || providerId.isBlank()) ? "unknown" : providerId;

        for (String url : found) {
            if (!claimSourceRepository.existsBySubClaimIdAndUrl(subClaimId, url)) {
                toSave.add(new ClaimSource(subClaimRef, attempt, url, safeProvider));
            }
        }
        if (!toSave.isEmpty()) {
            claimSourceRepository.saveAll(toSave);
        }
        return new ArrayList<>(found);
    }

    private LinkedHashSet<String> extractUrls(String raw) {
        LinkedHashSet<String> urls = new LinkedHashSet<>();
        if (raw == null || raw.isBlank()) return urls;

        Matcher matcher = URL_PATTERN.matcher(raw);
        while (matcher.find()) {
            String candidate = matcher.group().replaceAll("[.,;:!?]+$", "");
            if (candidate.length() > MAX_URL_LEN || candidate.contains("localhost")) continue;
            try {
                URI uri = URI.create(candidate);
                if (uri.getHost() != null && !uri.getHost().isBlank()) {
                    urls.add(candidate);
                }
            } catch (IllegalArgumentException ignored) {
                // Skip malformed URL-like strings
            }
        }
        return urls;
    }

    private ExecutionAttempt saveAttempt(
            UUID runId,
            UUID subClaimId,
            AttemptStepType stepType,
            int attemptNo,
            DiscoveredRoute route,
            String sanitizedParamsJson,
            String excerpt,
            Integer httpStatus,
            AttemptOutcome outcome,
            String fixDiff,
            int latencyMs
    ) {
        ExecutionAttempt attempt = new ExecutionAttempt();
        attempt.setRun(runRepository.getReferenceById(runId));
        attempt.setSubClaim(subClaimRepository.getReferenceById(subClaimId));
        attempt.setStepType(stepType);
        attempt.setAttemptNo(attemptNo);
        attempt.setProviderId(route.providerId());
        attempt.setRouteId(route.routeId());
        attempt.setAuthStatus(route.authStatus());
        attempt.setLearnedQuirks(route.learnedQuirks());
        attempt.setSanitizedParams(sanitizedParamsJson);
        attempt.setResponseExcerpt(excerpt);
        attempt.setHttpStatus(httpStatus);
        attempt.setOutcome(outcome);
        attempt.setFixDiff(truncate(fixDiff, 600));
        attempt.setLatencyMs(latencyMs);
        return attemptRepository.save(attempt);
    }

    private String serializeSanitizedParams(String routeId, ExecuteRequestParams params) {
        Map<String, Object> safe = new LinkedHashMap<>();
        safe.put("route_id", routeId);
        if (params.pathParams() != null) safe.put("path_params", scrubSecrets(params.pathParams()));
        if (params.query() != null) safe.put("query", scrubSecrets(params.query()));
        if (params.body() != null) safe.put("body", scrubSecrets(params.body()));
        return objectMapper.writeValueAsString(safe);
    }

    private Object scrubSecrets(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> clean = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String k = String.valueOf(entry.getKey());
                clean.put(k, SENSITIVE_KEY_PATTERN.matcher(k).matches() ? "[REDACTED]" : scrubSecrets(entry.getValue()));
            }
            return clean;
        }
        if (value instanceof List<?> list) {
            return list.stream().map(this::scrubSecrets).toList();
        }
        return value;
    }

    private String buildShallowDiff(ExecuteRequestParams before, ExecuteRequestParams after) {
        List<String> changes = new ArrayList<>();
        diffMaps("path_params", before.pathParams(), after.pathParams(), changes);
        diffMaps("query", before.query(), after.query(), changes);
        String oldBody = objectMapper.writeValueAsString(before.body());
        String newBody = objectMapper.writeValueAsString(after.body());
        if (!Objects.equals(oldBody, newBody)) {
            changes.add("body: " + truncate(oldBody, 120) + " -> " + truncate(newBody, 120));
        }
        return changes.isEmpty() ? "retried with normalized payload" : String.join("; ", changes);
    }

    private void diffMaps(String prefix, Map<String, Object> oldMap, Map<String, Object> newMap, List<String> out) {
        Map<String, Object> a = oldMap == null ? Map.of() : oldMap;
        Map<String, Object> b = newMap == null ? Map.of() : newMap;
        LinkedHashSet<String> keys = new LinkedHashSet<>(a.keySet());
        keys.addAll(b.keySet());
        for (String key : keys) {
            Object oldVal = a.get(key);
            Object newVal = b.get(key);
            if (!Objects.equals(oldVal, newVal)) {
                out.add(prefix + "." + key + ": " + oldVal + " -> " + newVal);
            }
        }
    }

    private Integer extractStatusCode(String text) {
        if (text == null) return null;
        Matcher m = STATUS_CODE_PATTERN.matcher(text);
        return m.find() ? Integer.parseInt(m.group(1)) : null;
    }

    private String safeStr(String value) {
        return value == null ? "" : value;
    }

    private String safeStr(String value, String fallback) {
        return (value == null || value.isBlank()) ? fallback : value;
    }

    private String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max) + "...[truncated]";
    }

    private record CallSnapshot(
            boolean ok,
            Integer httpStatus,
            String connectUrl,
            String payload,
            String errorMessage,
            int latencyMs,
            boolean timedOut
    ) {}

    private JsonNode unwrapResult(JsonNode root) {
        if (root.has("ok")) return root;
        JsonNode result = root.path("result");
        return result.isObject() ? result : root;
    }
}