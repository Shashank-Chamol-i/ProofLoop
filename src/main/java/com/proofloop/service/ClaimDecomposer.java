package com.proofloop.service;

import com.proofloop.client.GroqClient;
import com.proofloop.dto.SubClaimDraft;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class ClaimDecomposer {

    private static final int MAX_SUB_CLAIMS = 4;
    private static final int MAX_HINT_LEN = 160;

    private static final String SYSTEM_PROMPT = """
            You split a user's claim into 1 to 4 independent, single-fact statements that can be checked against live APIs.
            Return ONLY JSON in this exact format:
            {
              "claims": [
                { "text": "one concise checkable fact", "search_hint": "3 to 6 keywords describing what API data verifies it" }
              ]
            }
            Rules:
            - Maximum 4 claims. Do not duplicate facts.
            - Keep entity names, tickers, repo names, numbers, and dates inside `text`.
            - Make `search_hint` generic and API-oriented (e.g. "stock price quote", "github repository vulnerabilities", "academic papers solid state battery", "company registration legal entity").
            """;

    private final GroqClient groqClient;

    public List<SubClaimDraft> decompose(String originalClaim) {
        String cleaned = originalClaim == null ? "" : originalClaim.trim();
        if (cleaned.isEmpty()) {
            throw new IllegalArgumentException("Claim cannot be blank");
        }

        try {
            JsonNode root = groqClient.completeJson(SYSTEM_PROMPT, "Claim:\n" + cleaned);
            JsonNode listNode = root.isArray() ? root : root.path("claims");

            List<SubClaimDraft> drafts = new ArrayList<>();
            if (listNode.isArray()) {
                for (JsonNode item : listNode) {
                    if (drafts.size() >= MAX_SUB_CLAIMS) break;
                    String text = asTrimmedText(item.path("text"));
                    if (text.isBlank()) continue;
                    String hint = asTrimmedText(item.path("search_hint"));
                    if (hint.isBlank()) {
                        hint = shorten(text, 80);
                    }
                    drafts.add(new SubClaimDraft(text, shorten(hint, MAX_HINT_LEN)));
                }
            }
            if (!drafts.isEmpty()) {
                return drafts;
            }
        } catch (Exception e) {
            log.warn("Claim decomposition failed; falling back to single claim: {}", e.getMessage());
        }

        return List.of(new SubClaimDraft(cleaned, shorten(cleaned, MAX_HINT_LEN)));
    }

    private String asTrimmedText(JsonNode node) {
        return (node != null && node.isString()) ? node.asString().trim() : "";
    }

    private String shorten(String value, int maxLen) {
        return value.length() <= maxLen ? value : value.substring(0, maxLen).trim();
    }
}