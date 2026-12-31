package com.proofloop.client;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@Component
@Slf4j
public class GroqClient {

    private final URI apiUrl;
    private final String apiKey;
    private final String model;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GroqClient(
            @Value("${groq.api-url:https://api.groq.com/openai/v1/chat/completions}") String apiUrl,
            @Value("${GROQ_API_KEY:}") String apiKey,
            @Value("${groq.model:openai/gpt-oss-20b}") String model,
            ObjectMapper objectMapper
    ) {
        this.apiUrl = URI.create(apiUrl);
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null ? "" : model.trim();
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public JsonNode completeJson(String systemPrompt, String userPrompt) {
        String raw = callChatCompletion(systemPrompt, userPrompt);
        try {
            return parseCleanJson(raw);
        } catch (Exception firstParseErr) {
            log.warn("Groq returned invalid JSON; retrying once: {}", firstParseErr.getMessage());
            String repairPrompt = "Your previous reply was not valid JSON. Return ONLY valid JSON matching the requested schema. Previous reply:\n" + raw;
            String retried = callChatCompletion(systemPrompt, repairPrompt);
            return parseCleanJson(retried);
        }
    }

    private String callChatCompletion(String systemPrompt, String userPrompt) {
        if (apiKey.isBlank()) {
            throw new IllegalStateException("GROQ_API_KEY is missing or blank");
        }
        if (model.isBlank()) {
            throw new IllegalStateException("GROQ_MODEL is missing — set it to an active model from /openai/v1/models");
        }

        Map<String, Object> body = Map.of(
                "model", model,
                "temperature", 0.1,
                "response_format", Map.of("type", "json_object"),
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)
                )
        );
        String jsonBody = objectMapper.writeValueAsString(body);

        for (int attempt = 1; attempt <= 2; attempt++) {
            HttpRequest request = HttpRequest.newBuilder(apiUrl)
                    .timeout(Duration.ofSeconds(25))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response;
            try {
                response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("Interrupted calling Groq API", e);
            } catch (IOException e) {
                if (attempt == 1) {
                    sleepQuietly(600);
                    continue;
                }
                throw new RuntimeException("Network error calling Groq API: " + e.getMessage(), e);
            }

            int status = response.statusCode();
            String responseBody = response.body() == null ? "" : response.body();
            if (status >= 200 && status < 300) {
                JsonNode root = objectMapper.readTree(responseBody);
                JsonNode contentNode = root.path("choices").path(0).path("message").path("content");
                if (contentNode.isString()) {
                    return contentNode.asString();
                }
                throw new IllegalStateException("Groq reply missing choices[0].message.content");
            }

            if ((status == 429 || status >= 500) && attempt == 1) {
                log.warn("Groq returned HTTP {}; retrying once", status);
                sleepQuietly(700);
                continue;
            }
            throw new IllegalStateException("Groq HTTP " + status + ": " + truncate(responseBody, 300));
        }

        throw new IllegalStateException("Groq call failed after retry");
    }

    private JsonNode parseCleanJson(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.startsWith("```")) {
            trimmed = trimmed.replaceAll("^```(?:json)?\\s*", "").replaceAll("\\s*```$", "").trim();
        }
        return objectMapper.readTree(trimmed);
    }

    private void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}