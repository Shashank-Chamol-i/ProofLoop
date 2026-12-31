package com.proofloop.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ExecuteRequestParams(
        @JsonProperty("path_params") Map<String, Object> pathParams,
        @JsonProperty("query") Map<String, Object> query,
        @JsonProperty("body") Object body
) {}