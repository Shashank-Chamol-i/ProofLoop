package com.proofloop.client;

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
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class ProduckMcpClient {

    private final URI endpoint;
    private final String apiKey;
    private final Duration timeout;
    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final AtomicLong rpcId = new AtomicLong(1);

    public ProduckMcpClient(
            @Value("${produck.mcp-url:https://agentic.tryproduck.com/mcp}") String mcpUrl,
            @Value("${produck.api-key:pk_live_596c47c82495196f8c429175ff6530ae}") String apiKey,
            @Value("${produck.timeout-seconds:25}") long timeoutSeconds,
            ObjectMapper objectMapper
    ) {
        this.endpoint = URI.create(mcpUrl);
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.timeout = Duration.ofSeconds(timeoutSeconds);
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        this.objectMapper = objectMapper;
    }

    public McpToolResult callSearch(String jsCode) {
        return callTool("search", jsCode);
    }

    public McpToolResult callExecute(String jsCode) {
        return callTool("execute", jsCode);
    }

    private McpToolResult callTool(String toolName, String jsCode) {
        if (apiKey.isBlank()) {
            throw new IllegalStateException("PRODUCK_API_KEY is missing or blank");
        }

        long id = rpcId.getAndIncrement();
        Map<String, Object> rpcPayload = Map.of(
                "jsonrpc", "2.0",
                "id", id,
                "method", "tools/call",
                "params", Map.of(
                        "name", toolName,
                        "arguments", Map.of("code", jsCode)
                )
        );

        String requestBody = objectMapper.writeValueAsString(rpcPayload);
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(timeout)
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json, text/event-stream")
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        long started = System.currentTimeMillis();
        HttpResponse<String> response;
        try {
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RuntimeException("Interrupted calling Produck MCP tool: " + toolName, e);
        } catch (IOException e) {
            throw new RuntimeException("Network error calling Produck MCP tool " + toolName + ": " + e.getMessage(), e);
        }

        int latencyMs = (int) (System.currentTimeMillis() - started);
        int status = response.statusCode();
        String contentType = response.headers().firstValue("content-type").orElse("");
        String rawBody = response.body() == null ? "" : response.body();

        if (status < 200 || status >= 300) {
            return new McpToolResult(false, status, latencyMs, rawBody, "Produck HTTP " + status);
        }

        String jsonBody = unwrapIfSse(rawBody, contentType);
        JsonNode root = objectMapper.readTree(jsonBody);

        JsonNode errorNode = root.path("error");
        if (!errorNode.isMissingNode() && !errorNode.isNull()) {
            String msg = errorNode.path("message").isString()
                    ? errorNode.path("message").asString()
                    : errorNode.toString();
            return new McpToolResult(false, status, latencyMs, jsonBody, msg);
        }

        JsonNode resultNode = root.path("result");
        boolean isError = resultNode.path("isError").asBoolean(false);
        String text = extractFirstText(resultNode);
        return new McpToolResult(!isError, status, latencyMs, text, isError ? text : null);
    }

    private String unwrapIfSse(String body, String contentType) {
        if (!contentType.contains("text/event-stream")) {
            return body;
        }
        String lastData = body;
        for (String line : body.split("\\r?\\n")) {
            if (line.startsWith("data:")) {
                String candidate = line.substring(5).trim();
                if (!candidate.isEmpty()) {
                    lastData = candidate;
                }
            }
        }
        return lastData;
    }

    private String extractFirstText(JsonNode resultNode) {
        JsonNode content = resultNode.path("content");
        if (content.isArray() && !content.isEmpty()) {
            JsonNode textNode = content.get(0).path("text");
            if (textNode.isString()) {
                return textNode.asString();
            }
        }
        return resultNode.toString();
    }

    public record McpToolResult(
            boolean ok,
            int httpStatus,
            int latencyMs,
            String payload,
            String errorMessage
    ) {}
}