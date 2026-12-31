package com.proofloop.service;

import com.proofloop.model.RunEvent;
import com.proofloop.model.SubClaim;
import com.proofloop.model.VerificationRun;
import com.proofloop.model.enums.RunEventType;
import com.proofloop.model.enums.RunStatus;
import com.proofloop.repository.RunEventRepository;
import com.proofloop.repository.SubClaimRepository;
import com.proofloop.repository.VerificationRunRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

@Service
@RequiredArgsConstructor
@Slf4j
public class RunEventService {

    private static final long SSE_TIMEOUT_MS = 90_000L;

    private final VerificationRunRepository runRepository;
    private final SubClaimRepository subClaimRepository;
    private final RunEventRepository eventRepository;
    private final ObjectMapper objectMapper;

    private final ConcurrentHashMap<UUID, Object> runLocks = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, AtomicInteger> seqCounters = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, CopyOnWriteArrayList<SseEmitter>> emittersByRun = new ConcurrentHashMap<>();

    public void emit(UUID runId, RunEventType eventType, UUID subClaimId, Map<String, Object> data) {
        Object lock = runLocks.computeIfAbsent(runId, id -> new Object());
        synchronized (lock) {
            int seqNo = nextSeqNo(runId);
            String payloadJson = objectMapper.writeValueAsString(data == null ? Map.of() : data);

            VerificationRun runRef = runRepository.getReferenceById(runId);
            SubClaim subClaimRef = subClaimId != null ? subClaimRepository.getReferenceById(subClaimId) : null;
            RunEvent saved = eventRepository.save(new RunEvent(runRef, seqNo, eventType, subClaimRef, payloadJson));

            String envelope = buildEnvelopeJson(saved.getSeqNo(), saved.getEventType(), subClaimId, saved.getCreatedAt(), data);
            CopyOnWriteArrayList<SseEmitter> listeners = emittersByRun.get(runId);
            if (listeners == null || listeners.isEmpty()) {
                return;
            }

            for (SseEmitter emitter : listeners) {
                try {
                    emitter.send(SseEmitter.event()
                            .id(String.valueOf(saved.getSeqNo()))
                            .data(envelope, MediaType.APPLICATION_JSON));
                } catch (IOException | IllegalStateException ex) {
                    listeners.remove(emitter);
                }
            }
        }
    }

    public SseEmitter subscribe(UUID runId, int lastSeqNo) {
        VerificationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new NoSuchElementException("Run not found: " + runId));

        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        Object lock = runLocks.computeIfAbsent(runId, id -> new Object());

        synchronized (lock) {
            List<RunEvent> missed = eventRepository.findByRunIdAndSeqNoGreaterThanOrderBySeqNoAsc(runId, lastSeqNo);
            for (RunEvent ev : missed) {
                try {
                    UUID scId = ev.getSubClaim() != null ? ev.getSubClaim().getId() : null;
                    Object parsedData = objectMapper.readValue(ev.getPayloadJson(), Object.class);
                    String envelope = buildEnvelopeJson(ev.getSeqNo(), ev.getEventType(), scId, ev.getCreatedAt(), parsedData);
                    emitter.send(SseEmitter.event()
                            .id(String.valueOf(ev.getSeqNo()))
                            .data(envelope, MediaType.APPLICATION_JSON));
                } catch (IOException | IllegalStateException ex) {
                    emitter.complete();
                    return emitter;
                }
            }

            RunStatus status = runRepository.findById(runId).map(VerificationRun::getRunStatus).orElse(run.getRunStatus());
            if (isTerminal(status)) {
                emitter.complete();
                return emitter;
            }

            CopyOnWriteArrayList<SseEmitter> listeners = emittersByRun.computeIfAbsent(runId, id -> new CopyOnWriteArrayList<>());
            listeners.add(emitter);
            emitter.onCompletion(() -> listeners.remove(emitter));
            emitter.onTimeout(() -> {
                listeners.remove(emitter);
                emitter.complete();
            });
            emitter.onError(ex -> listeners.remove(emitter));
        }

        return emitter;
    }

    public void completeStream(UUID runId) {
        Object lock = runLocks.computeIfAbsent(runId, id -> new Object());
        synchronized (lock) {
            CopyOnWriteArrayList<SseEmitter> listeners = emittersByRun.remove(runId);
            if (listeners != null) {
                for (SseEmitter emitter : listeners) {
                    try {
                        emitter.complete();
                    } catch (Exception ignored) {
                    }
                }
            }
            // Do NOT remove seqCounters or runLocks here — late virtual threads may still emit
            // after a 50s deadline. Leaving them intact avoids resetting seq_no back to 1.
        }
    }

    private int nextSeqNo(UUID runId) {
        AtomicInteger counter = seqCounters.computeIfAbsent(runId, id -> {
            int maxExisting = eventRepository.findTopByRunIdOrderBySeqNoDesc(id)
                    .map(RunEvent::getSeqNo)
                    .orElse(0);
            return new AtomicInteger(maxExisting);
        });
        return counter.incrementAndGet();
    }

    private boolean isTerminal(RunStatus status) {
        return status == RunStatus.COMPLETED || status == RunStatus.PARTIAL_FAIL || status == RunStatus.FAILED;
    }

    private String buildEnvelopeJson(int seqNo, RunEventType eventType, UUID subClaimId, Instant createdAt, Object data) {
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("seqNo", seqNo);
        envelope.put("eventType", eventType.name());
        envelope.put("subClaimId", subClaimId != null ? subClaimId.toString() : null);
        envelope.put("createdAt", createdAt != null ? createdAt.toString() : Instant.now().toString());
        envelope.put("data", data == null ? Map.of() : data);
        return objectMapper.writeValueAsString(envelope);
    }
}