import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { RunSummary, SubClaimView, Verdict } from '../types';
import { formatDuration, verdictLabel } from '../utils/formatter';

function accent(verdict: Verdict | null): string {
  switch (verdict) {
    case 'VERIFIED':
      return 'from-emerald-400/25 via-cyan-400/10 to-transparent border-emerald-400/40';
    case 'REFUTED':
      return 'from-rose-500/25 via-orange-400/10 to-transparent border-rose-400/40';
    case 'PARTIAL':
      return 'from-amber-400/25 via-yellow-300/10 to-transparent border-amber-400/40';
    default:
      return 'from-zinc-500/20 via-zinc-700/10 to-transparent border-white/15';
  }
}

interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  run: RunSummary;
  subClaims: SubClaimView[];
  citedCount: number;
  onCopyMarkdown: () => void;
  onCopyText: () => void;
  onDownloadJson: () => void;
}

export default function ShareCardModal({
  open,
  onClose,
  run,
  subClaims,
  citedCount,
  onCopyMarkdown,
  onCopyText,
  onDownloadJson,
}: ShareCardModalProps) {
  if (!open) return null;
  const elapsed = formatDuration(run.createdAt, run.completedAt);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

      <div className="anim-enter relative z-10 w-full max-w-lg space-y-4">
        {/* Screenshot-ready Verdict Receipt Card */}
        <div
          className={`overflow-hidden rounded-3xl border bg-[#070a11] bg-gradient-to-br p-6 shadow-2xl ${accent(
            run.overallVerdict
          )}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-cyan-300" />
              <span className="font-bold tracking-tight text-white">ProofLoop Receipt</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            {run.overallVerdict === 'VERIFIED' ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
            ) : run.overallVerdict === 'REFUTED' ? (
              <XCircle className="h-6 w-6 text-rose-400" />
            ) : run.overallVerdict === 'PARTIAL' ? (
              <AlertTriangle className="h-6 w-6 text-amber-400" />
            ) : (
              <ShieldAlert className="h-6 w-6 text-zinc-400" />
            )}
            <span className="font-mono text-lg font-bold tracking-wider text-white">
              {verdictLabel(run.overallVerdict)}
            </span>
            {elapsed && <span className="font-mono text-xs text-zinc-400">· {elapsed}</span>}
          </div>

          <p className="mt-3 rounded-xl border border-white/10 bg-black/45 p-3.5 text-sm leading-relaxed text-zinc-100">
            &ldquo;{run.originalClaim}&rdquo;
          </p>

          <div className="mt-4 space-y-2">
            {subClaims.map((sc) => (
              <div
                key={sc.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 text-xs"
              >
                <span className="text-zinc-300">{sc.claimText}</span>
                <span className="shrink-0 font-mono text-[10px] font-bold text-zinc-100">
                  {sc.verdict ?? sc.status}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 font-mono text-[10px] text-zinc-400">
            <span>
              {run.apisCalledCount} live APIs · {run.retriesHealedCount} healed · {citedCount} cited URLs
            </span>
            <span>#{run.id.slice(0, 8)}</span>
          </div>
        </div>

        {/* Export Controls */}
        <div className="surface-glass flex flex-wrap items-center justify-center gap-2 rounded-2xl p-3">
          <button
            type="button"
            onClick={onCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <FileText className="h-3.5 w-3.5" />
            Copy Markdown
          </button>
          <button
            type="button"
            onClick={onCopyText}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Text
          </button>
          <button
            type="button"
            onClick={onDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            JSON Audit
          </button>
        </div>
      </div>
    </div>
  );
}