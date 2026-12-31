package com.proofloop.controller;

import com.proofloop.client.ProduckMcpClient;
import lombok.AllArgsConstructor;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/health")
@RequiredArgsConstructor

public class HealthController {

    private final ProduckMcpClient produckClient;

    @GetMapping("/produck")
    public ResponseEntity checkProduck() {
        String js = "async () => ({ count: services.length, categories: [...new Set(services.map(s => s.category))] })";
        ProduckMcpClient.McpToolResult result = produckClient.callSearch(js);

        if (!result.ok()) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of(
                    "ok", false,
                    "httpStatus", result.httpStatus(),
                    "latencyMs", result.latencyMs(),
                    "error", result.errorMessage() == null ? "Unknown error" : result.errorMessage()
            ));
        }

        return ResponseEntity.ok(Map.of(
                "ok", true,
                "httpStatus", result.httpStatus(),
                "latencyMs", result.latencyMs(),
                "catalog", result.payload()
        ));
    }
}