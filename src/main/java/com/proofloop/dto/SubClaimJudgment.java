package com.proofloop.dto;

import com.proofloop.model.enums.Verdict;

import java.util.List;

public record SubClaimJudgment(
        Verdict verdict,
        String reason,
        List<String> citedUrls,
        int droppedHallucinatedUrls
) {}