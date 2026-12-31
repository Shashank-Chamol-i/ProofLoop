package com.proofloop.service;

import com.proofloop.client.GroqClient;
import com.proofloop.dto.ExecuteResult;
import com.proofloop.dto.SubClaimJudgment;
import com.proofloop.model.ClaimSource;
import com.proofloop.model.enums.Verdict;
import com.proofloop.repository.ClaimSourceRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class EvidenceVerifier {

    private static final int MAX_URLS_IN_PROMPT = 25;
    private static final int MAX_EVIDENCE_CHARS = 7500;

    private static final String SYSTEM_PROMPT = """
            You verify ONE factual statement using ONLY the provided live API responses.
            Return ONLY JSON in this exact format:
            {
              "verdict": "VERIFIED | PARTIAL | REFUTED | UNVERIFIED",
              "reason": "1 to 2 clear sentences citing concrete values/facts from the API data.",
              "cited_urls": ["exact URL from the provided Available URLs list"]
            }
            Rules:
            - VERIFIED: retrieved data directly supports the statement.
            - REFUTED: retrieved data directly contradicts the statement (numbers, status, facts mismatch).
            - PARTIAL: part of the statement holds, part fails or lacks confirmation.
            - UNVERIFIED: retrieved data does not actually address the statement or is ambiguous.
            - Copy cited_urls verbatim from Available URLs. Do NOT invent, shorten, or guess URLs.
            """;

    private final GroqClient groqClient;
    private final ClaimSourceRepository claimSourceRepository;

    public SubClaimJudgment verify(UUID subClaimId, String claimText, ExecuteResult execResult) {
        if (!execResult.succeeded() || execResult.excerpts().isEmpty()) {
            String reason = buildUnverifiedReason(execResult);
            return new SubClaimJudgment(Verdict.UNVERIFIED, reason, List.of(), 0);
        }

        List<ClaimSource> savedSources = claimSourceRepository.findBySubClaimId(subClaimId);
        Map<String, ClaimSource> sourceByUrl = new LinkedHashMap<>();
        for (ClaimSource src : savedSources) {
            sourceByUrl.put(src.getUrl().trim(), src);
        }

        StringBuilder evidenceBlock = new StringBuilder();
        for (int i = 0; i < execResult.excerpts().size(); i++) {
            String provider = i < execResult.providerIdsUsed().size() ? execResult.providerIdsUsed().get(i) : "api";
            evidenceBlock.append("--- Provider: ").append(provider).append(" ---\n")
                    .append(execResult.excerpts().get(i)).append("\n");
            if (evidenceBlock.length() >= MAX_EVIDENCE_CHARS) {
                break;
            }
        }
        String evidence = truncate(evidenceBlock.toString(), MAX_EVIDENCE_CHARS);

        List<String> promptUrls = new ArrayList<>(sourceByUrl.keySet());
        if (promptUrls.size() > MAX_URLS_IN_PROMPT) {
            promptUrls = promptUrls.subList(0, MAX_URLS_IN_PROMPT);
        }

        String userPrompt = "Statement:\n" + claimText
                + "\n\nLive API Data:\n" + evidence
                + "\n\nAvailable URLs:\n" + (promptUrls.isEmpty() ? "(none)" : String.join("\n", promptUrls));

        try {
            JsonNode root = groqClient.completeJson(SYSTEM_PROMPT, userPrompt);
            Verdict verdict = parseVerdict(root.path("verdict"));
            String reason = root.path("reason").isString()
                    ? root.path("reason").asString().trim()
                    : "Evaluated against retrieved API responses.";

            LinkedHashSet<String> verifiedUrls = new LinkedHashSet<>();
            List<ClaimSource> newlyCited = new ArrayList<>();
            int droppedCount = 0;

            JsonNode citedNode = root.path("cited_urls");
            if (citedNode.isArray()) {
                for (JsonNode item : citedNode) {
                    if (!item.isString()) continue;
                    String rawUrl = item.asString().trim();
                    if (rawUrl.isEmpty()) continue;

                    ClaimSource match = sourceByUrl.get(rawUrl);
                    if (match != null) {
                        if (verifiedUrls.add(match.getUrl()) && !match.isCited()) {
                            match.setCited(true);
                            newlyCited.add(match);
                        }
                    } else {
                        droppedCount++;
                        log.warn("URL Guard dropped unverified citation for subClaim={}: {}", subClaimId, rawUrl);
                    }
                }
            }

            if (!newlyCited.isEmpty()) {
                claimSourceRepository.saveAll(newlyCited);
            }
            return new SubClaimJudgment(verdict, reason, new ArrayList<>(verifiedUrls), droppedCount);
        } catch (Exception e) {
            log.warn("Evidence verification via Groq failed for subClaim={}: {}", subClaimId, e.getMessage());
            String providers = execResult.providerIdsUsed().isEmpty()
                    ? "live APIs"
                    : String.join(", ", execResult.providerIdsUsed());
            return new SubClaimJudgment(
                    Verdict.UNVERIFIED,
                    "Retrieved data from " + providers + ", but automated verdict evaluation failed. Inspect captured sources below.",
                    List.of(),
                    0
            );
        }
    }

    private Verdict parseVerdict(JsonNode node) {
        if (node == null || !node.isString()) return Verdict.UNVERIFIED;
        String val = node.asString().trim().toUpperCase(Locale.ROOT);
        return switch (val) {
            case "VERIFIED" -> Verdict.VERIFIED;
            case "PARTIAL" -> Verdict.PARTIAL;
            case "REFUTED" -> Verdict.REFUTED;
            default -> Verdict.UNVERIFIED;
        };
    }

    private String buildUnverifiedReason(ExecuteResult execResult) {
        if (execResult.connectProvider() != null && execResult.finalError() != null
                && execResult.finalError().toLowerCase(Locale.ROOT).contains("connect")) {
            return "Requires connecting provider '" + execResult.connectProvider() + "' before this check can run.";
        }
        String err = execResult.finalError();
        if (err == null || err.isBlank()) {
            return "No matching live API data returned to verify this statement.";
        }
        return "Could not verify via live APIs: " + truncate(err, 220);
    }

    private String truncate(String s, int max) {
        return (s == null || s.length() <= max) ? s : s.substring(0, max) + "...[truncated]";
    }
}