import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FastForward, Square, XCircle } from 'lucide-react';
import {
  buildStreamUrl,
  checkProduckHealth,
  fetchRecentRuns,
  fetchRunDetail,
  startVerification,
} from './api';
import type {
  AttemptView,
  LiveEventEnvelope,
  RunDetail,
  RunSummary,
  SubClaimView,
  Verdict,
} from './types';
import AmbientBackdrop, { type BackdropMood } from './components/AmbientBackdrop';
import HeaderBar from './components/HeaderBar';
import HeroComposer from './components/HeroComposer';
import LivePipelineGraph from './components/LivePipelineGraph';
import VerdictHero from './components/VerdicHero';
import SubClaimDeck from './components/SubClaimDeck';
import TraceDock from './components/TraceDock';
import HistoryDrawer from './components/HistoryDrawer';
import ShareCardModal from './components/ShareCardModal';
import {
  buildChallengeClaim,
  buildMarkdownReport,
  buildPlainTextReport,
  downloadJsonAudit,
  parseJsonSafe,
} from './utils/formatter';
import { playSound } from './utils/soundFx';

export default function App() {
  const [claimInput, setClaimInput] = useState('');
  const [health, setHealth] = useState<'checking' | 'ok' | 'down'>('checking');
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [recentRuns, setRecentRuns] = useState<RunSummary[]>([]);
  const [activeRun, setActiveRun] = useState<RunSummary | null>(null);
  const [lastDetail, setLastDetail] = useState<RunDetail | null>(null);
  const [subClaims, setSubClaims] = useState<SubClaimView[]>([]);
  const [attempts, setAttempts] = useState<AttemptView[]>([]);
  const [events, setEvents] = useState<LiveEventEnvelope[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);

  // Drawers, modals, filters
  const [historyOpen, setHistoryOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [traceSubClaimFilter, setTraceSubClaimFilter] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [filterFlagged, setFilterFlagged] = useState(false);

  // Replay status
  const [replayState, setReplayState] = useState<{ index: number; total: number } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const replayTimerRef = useRef<number | null>(null);
  const replayDataRef = useRef<{ detail: RunDetail; envelopes: LiveEventEnvelope[] } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const stopReplay = useCallback(() => {
    if (replayTimerRef.current) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setReplayState(null);
  }, []);

  const closeStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  const refreshHealth = useCallback(async () => {
    setHealth('checking');
    try {
      const h = await checkProduckHealth();
      setHealth(h.ok ? 'ok' : 'down');
      setHealthLatency(h.latencyMs ?? null);
    } catch {
      setHealth('down');
      setHealthLatency(null);
    }
  }, []);

  const loadRecentRuns = useCallback(async () => {
    try {
      setRecentRuns(await fetchRecentRuns());
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void loadRecentRuns();
    return () => {
      closeStream();
      stopReplay();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [refreshHealth, loadRecentRuns, closeStream, stopReplay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShareOpen(false);
        setTraceOpen(false);
        setHistoryOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hydrateRun = useCallback(
    async (runId: string) => {
      try {
        const detail = await fetchRunDetail(runId);
        setLastDetail(detail);
        setActiveRun(detail.run);
        setSubClaims(detail.subClaims);
        setAttempts(detail.attempts);
        setEvents(
          detail.events.map((ev) => ({
            seqNo: ev.seqNo,
            eventType: ev.eventType,
            subClaimId: ev.subClaimId,
            createdAt: ev.createdAt,
            data: parseJsonSafe(ev.payloadJson),
          }))
        );
        void loadRecentRuns();
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed loading run.');
      }
    },
    [loadRecentRuns]
  );

  const applyEvent = useCallback(
    (ev: LiveEventEnvelope, runId: string, isLiveSource: boolean) => {
      setEvents((prev) => (prev.some((p) => p.seqNo === ev.seqNo) ? prev : [...prev, ev]));
      const d = ev.data;

      if (ev.eventType === 'CLAIMS_SPLIT' && Array.isArray(d.claims)) {
        const items = d.claims as Array<Record<string, unknown>>;
        setSubClaims(
          items.map((item) => ({
            id: String(item.id),
            claimOrder: Number(item.order ?? 1),
            claimText: String(item.text ?? ''),
            searchHint: String(item.searchHint ?? ''),
            status: 'SEARCHING',
            verdict: null,
            reason: null,
            connectProvider: null,
            connectUrl: null,
            sources: [],
          }))
        );
        setActiveRun((prev) => (prev ? { ...prev, subClaimCount: items.length } : prev));
        playSound('discover', soundEnabled);
      }

      if (ev.eventType === 'AUTH_SKIPPED' && ev.subClaimId) {
        setSubClaims((prev) =>
          prev.map((sc) =>
            sc.id === ev.subClaimId && !sc.connectProvider
              ? {
                  ...sc,
                  connectProvider: typeof d.providerId === 'string' ? d.providerId : null,
                  connectUrl: typeof d.connectUrl === 'string' ? d.connectUrl : null,
                }
              : sc
          )
        );
        playSound('skip', soundEnabled);
      }

      if (ev.eventType === 'ROUTE_FOUND' && ev.subClaimId) {
        setSubClaims((prev) =>
          prev.map((sc) => (sc.id === ev.subClaimId ? { ...sc, status: 'EXECUTING' } : sc))
        );
        playSound('discover', soundEnabled);
      }

      if (ev.eventType === 'RETRY_DIFF') {
        playSound('heal', soundEnabled);
      }

      if (ev.eventType === 'EXEC_OK' && ev.subClaimId) {
        setSubClaims((prev) =>
          prev.map((sc) => (sc.id === ev.subClaimId ? { ...sc, status: 'JUDGING' } : sc))
        );
        playSound('exec', soundEnabled);
      }

      if (ev.eventType === 'SUBCLAIM_VERDICT' && ev.subClaimId) {
        const cited = Array.isArray(d.citedUrls) ? (d.citedUrls as string[]) : [];
        const providers = Array.isArray(d.providers) ? (d.providers as string[]) : [];
        setSubClaims((prev) =>
          prev.map((sc) =>
            sc.id === ev.subClaimId
              ? {
                  ...sc,
                  status: 'DONE',
                  verdict: (typeof d.verdict === 'string' ? d.verdict : 'UNVERIFIED') as Verdict,
                  reason: typeof d.reason === 'string' ? d.reason : null,
                  providers,
                  droppedUrls: typeof d.droppedUrls === 'number' ? d.droppedUrls : 0,
                  healedCount: typeof d.healedCount === 'number' ? d.healedCount : 0,
                  connectProvider:
                    sc.connectProvider ?? (typeof d.connectProvider === 'string' ? d.connectProvider : null),
                  connectUrl:
                    sc.connectUrl ?? (typeof d.connectUrl === 'string' ? d.connectUrl : null),
                  sources: cited.map((url) => ({
                    url,
                    providerId: providers[0] ?? 'api',
                    cited: true,
                  })),
                }
              : sc
          )
        );
      }

      if (ev.eventType === 'RUN_COMPLETE') {
        const overall = (typeof d.overallVerdict === 'string' ? d.overallVerdict : 'UNVERIFIED') as Verdict;
        setActiveRun((prev) =>
          prev
            ? {
                ...prev,
                runStatus: (typeof d.runStatus === 'string' ? d.runStatus : 'COMPLETED') as RunSummary['runStatus'],
                overallVerdict: overall,
                summaryText: typeof d.summaryText === 'string' ? d.summaryText : prev.summaryText,
                apisCalledCount: typeof d.apisCalledCount === 'number' ? d.apisCalledCount : prev.apisCalledCount,
                retriesHealedCount:
                  typeof d.retriesHealedCount === 'number' ? d.retriesHealedCount : prev.retriesHealedCount,
                completedAt: ev.createdAt,
              }
            : prev
        );
        if (overall === 'VERIFIED') playSound('verified', soundEnabled);
        else if (overall === 'REFUTED') playSound('refuted', soundEnabled);
        else if (overall === 'PARTIAL') playSound('partial', soundEnabled);
        else playSound('unverified', soundEnabled);

        if (isLiveSource) {
          closeStream();
          void hydrateRun(runId);
        }
      }

      if (ev.eventType === 'ERROR' && ev.subClaimId === null && isLiveSource) {
        closeStream();
        setErrorBanner(typeof d.message === 'string' ? d.message : 'Run encountered an error.');
        void hydrateRun(runId);
      }
    },
    [soundEnabled, closeStream, hydrateRun]
  );

  async function handleStartRun(claimOverride?: string) {
    const targetClaim = (claimOverride ?? claimInput).trim();
    if (!targetClaim || isStreaming) return;

    playSound('click', soundEnabled);
    closeStream();
    stopReplay();
    setErrorBanner(null);
    setSelectedProvider(null);
    setFilterFlagged(false);
    setTraceSubClaimFilter(null);
    setSubClaims([]);
    setAttempts([]);
    setEvents([]);
    setLastDetail(null);

    try {
      const { runId } = await startVerification(targetClaim);
      setClaimInput(targetClaim);
      setActiveRun({
        id: runId,
        originalClaim: targetClaim,
        runStatus: 'RUNNING',
        overallVerdict: null,
        summaryText: 'Decomposing claim and scouting Produck APIs…',
        subClaimCount: 0,
        apisCalledCount: 0,
        retriesHealedCount: 0,
        errorMessage: null,
        createdAt: new Date().toISOString(),
        completedAt: null,
      });
      setIsStreaming(true);

      const es = new EventSource(buildStreamUrl(runId));
      eventSourceRef.current = es;
      es.onmessage = (msg) => {
        try {
          applyEvent(JSON.parse(msg.data) as LiveEventEnvelope, runId, true);
        } catch {
          // Ignore malformed chunk
        }
      };
      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) {
          closeStream();
        }
      };
    } catch (err) {
      setIsStreaming(false);
      setErrorBanner(err instanceof Error ? err.message : 'Could not start verification.');
    }
  }

  async function handleReplayRun(runId: string) {
    closeStream();
    stopReplay();
    setHistoryOpen(false);
    setErrorBanner(null);
    setSelectedProvider(null);
    setFilterFlagged(false);

    try {
      const detail = lastDetail?.run.id === runId ? lastDetail : await fetchRunDetail(runId);
      const envelopes: LiveEventEnvelope[] = detail.events.map((ev) => ({
        seqNo: ev.seqNo,
        eventType: ev.eventType,
        subClaimId: ev.subClaimId,
        createdAt: ev.createdAt,
        data: parseJsonSafe(ev.payloadJson),
      }));

      if (envelopes.length === 0) {
        await hydrateRun(runId);
        return;
      }

      replayDataRef.current = { detail, envelopes };
      setClaimInput(detail.run.originalClaim);
      setLastDetail(detail);
      setSubClaims([]);
      setAttempts([]);
      setEvents([]);
      setActiveRun({
        ...detail.run,
        runStatus: 'RUNNING',
        overallVerdict: null,
        completedAt: null,
      });
      setIsStreaming(true);
      setReplayState({ index: 0, total: envelopes.length });

      let cursor = 0;
      const fireNext = () => {
        if (cursor >= envelopes.length) {
          stopReplay();
          setIsStreaming(false);
          setActiveRun(detail.run);
          setSubClaims(detail.subClaims);
          setAttempts(detail.attempts);
          setEvents(envelopes);
          showToast('Replay complete');
          return;
        }
        applyEvent(envelopes[cursor], runId, false);
        cursor += 1;
        setReplayState({ index: cursor, total: envelopes.length });
      };

      fireNext();
      replayTimerRef.current = window.setInterval(fireNext, 460);
    } catch (err) {
      setIsStreaming(false);
      setErrorBanner(err instanceof Error ? err.message : 'Replay failed.');
    }
  }

  function handleSkipReplay() {
    const saved = replayDataRef.current;
    stopReplay();
    setIsStreaming(false);
    if (saved) {
      setActiveRun(saved.detail.run);
      setSubClaims(saved.detail.subClaims);
      setAttempts(saved.detail.attempts);
      setEvents(saved.envelopes);
    }
  }

  function handleCopyText(text: string, label: string) {
    void navigator.clipboard.writeText(text).then(() => showToast(label));
  }

  function handleDownloadAudit() {
    if (!activeRun) return;
    const bundle: RunDetail = lastDetail && lastDetail.run.id === activeRun.id
      ? lastDetail
      : {
          run: activeRun,
          subClaims,
          attempts,
          events: events.map((ev) => ({
            seqNo: ev.seqNo,
            eventType: ev.eventType,
            subClaimId: ev.subClaimId,
            payloadJson: JSON.stringify(ev.data),
            createdAt: ev.createdAt,
          })),
        };
    downloadJsonAudit(bundle);
    showToast('Audit JSON downloaded');
  }

  const rawUrlsCount = useMemo(
    () => subClaims.reduce((acc, sc) => acc + sc.sources.length, 0),
    [subClaims]
  );

  const citedUrlsCount = useMemo(
    () => subClaims.reduce((acc, sc) => acc + sc.sources.filter((s) => s.cited).length, 0),
    [subClaims]
  );

  const mood: BackdropMood = isStreaming
    ? 'RUNNING'
    : activeRun?.overallVerdict
      ? activeRun.overallVerdict
      : 'IDLE';

  return (
    <div className="min-h-screen text-zinc-100">
      <AmbientBackdrop mood={mood} />

      <HeaderBar
        health={health}
        healthLatency={healthLatency}
        onRefreshHealth={() => void refreshHealth()}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        recentCount={recentRuns.length}
        onOpenHistory={() => {
          setHistoryOpen(true);
          void loadRecentRuns();
        }}
        traceCount={events.length}
        onOpenTrace={() => {
          setTraceSubClaimFilter(null);
          setTraceOpen(true);
        }}
        hasActiveRun={Boolean(activeRun)}
        onGoHome={() => {
          closeStream();
          stopReplay();
          setActiveRun(null);
          setErrorBanner(null);
          setSelectedProvider(null);
          setFilterFlagged(false);
        }}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 pb-20 sm:px-6">
        <HeroComposer
          claimInput={claimInput}
          onChangeClaim={setClaimInput}
          onSubmit={(override) => void handleStartRun(override)}
          isStreaming={isStreaming}
          isCompact={Boolean(activeRun)}
        />

        {errorBanner && (
          <div className="anim-enter flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        {activeRun && (
          <>
            <VerdictHero
              run={activeRun}
              subClaims={subClaims}
              rawUrlsCount={rawUrlsCount}
              citedUrlsCount={citedUrlsCount}
              isStreaming={isStreaming}
              onCopySummary={() =>
                handleCopyText(buildPlainTextReport(activeRun, subClaims), 'Report copied to clipboard')
              }
              onOpenShareCard={() => setShareOpen(true)}
              onDownloadAudit={handleDownloadAudit}
              onChallengeClaim={() => {
                const challenged = buildChallengeClaim(activeRun.originalClaim);
                setClaimInput(challenged);
                void handleStartRun(challenged);
              }}
              onReplayRun={() => void handleReplayRun(activeRun.id)}
              onFilterFlagged={() => setFilterFlagged((v) => !v)}
              isFiltered={filterFlagged}
            />

            <LivePipelineGraph
              run={activeRun}
              subClaims={subClaims}
              attempts={attempts}
              events={events}
              isStreaming={isStreaming}
              selectedProvider={selectedProvider}
              onSelectProvider={setSelectedProvider}
            />

            <SubClaimDeck
              subClaims={subClaims}
              attempts={attempts}
              filterFlagged={filterFlagged}
              onClearFilter={() => {
                setFilterFlagged(false);
                setSelectedProvider(null);
              }}
              selectedProvider={selectedProvider}
              onCopyText={handleCopyText}
              onOpenTraceForSubClaim={(scId) => {
                setTraceSubClaimFilter(scId);
                setTraceOpen(true);
              }}
            />
          </>
        )}
      </main>

      {/* Replay Floating Controller */}
      {replayState && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-fuchsia-400/40 bg-[#0d111a]/95 px-4 py-2 font-mono text-xs text-fuchsia-100 shadow-2xl backdrop-blur-xl">
          <span className="h-2 w-2 animate-pulse rounded-full bg-fuchsia-400" />
          <span>
            REPLAY {replayState.index}/{replayState.total}
          </span>
          <button
            type="button"
            onClick={handleSkipReplay}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] hover:bg-white/20"
          >
            <FastForward className="h-3 w-3" />
            End
          </button>
          <button
            type="button"
            onClick={handleSkipReplay}
            className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-1 text-[10px] text-rose-200 hover:bg-rose-500/30"
          >
            <Square className="h-2.5 w-2.5" />
            Stop
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="anim-enter fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-[#0c1412]/95 px-4 py-2 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur">
          <Check className="h-3.5 w-3.5" />
          {toast}
        </div>
      )}

      <TraceDock
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        events={events}
        isStreaming={isStreaming}
        subClaimFilter={traceSubClaimFilter}
        onClearSubClaimFilter={() => setTraceSubClaimFilter(null)}
        onCopyTrace={() =>
          handleCopyText(JSON.stringify(events, null, 2), 'Full trace JSON copied')
        }
      />

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        runs={recentRuns}
        activeRunId={activeRun?.id ?? null}
        onSelectRun={(id) => {
          closeStream();
          stopReplay();
          setHistoryOpen(false);
          setSelectedProvider(null);
          setFilterFlagged(false);
          void hydrateRun(id);
        }}
        onReplayRun={(id) => void handleReplayRun(id)}
      />

      {activeRun && (
        <ShareCardModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          run={activeRun}
          subClaims={subClaims}
          citedCount={citedUrlsCount}
          onCopyMarkdown={() =>
            handleCopyText(buildMarkdownReport(activeRun, subClaims), 'Markdown copied')
          }
          onCopyText={() =>
            handleCopyText(buildPlainTextReport(activeRun, subClaims), 'Plain text copied')
          }
          onDownloadJson={handleDownloadAudit}
        />
      )}
    </div>
  );
}