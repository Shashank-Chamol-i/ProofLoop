package com.proofloop.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record SubClaimDraft(
        String text,
        @JsonProperty("search_hint") String searchHint
) {}