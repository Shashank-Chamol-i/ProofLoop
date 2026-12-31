import type { ParsedQuirk, RunDetail, RunSummary, SubClaimView, Verdict } from '../types';

export function parseQuirks(raw: string | null): ParsedQuirk[] {
  if (!raw || !raw.trim() || raw.trim() === '[]') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        rule: typeof item.rule === 'string' ? item.rule : JSON.stringify(item),
        source: typeof item.source === 'string' ? item.source : undefined,
        confidence: typeof item.confidence === 'number' ? item.confidence : undefined,
      }));
  } catch {
    return [{ rule: raw }];
  }
}

export function parseJsonSafe(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function prettyJson(raw: string | null): string {
  if (!raw) return '{}';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

export function shortenUrl(url: string, maxLen = 58): string {
  try {
    const u = new URL(url);
    const full = `${u.hostname.replace(/^www\./, '')}${u.pathname}${u.search}`;
    return full.length <= maxLen ? full : `${full.slice(0, maxLen - 1)}…`;
  } catch {
    return url.length <= maxLen ? url : `${url.slice(0, maxLen - 1)}…`;
  }
}

export function formatDuration(startIso?: string | null, endIso?: string | null): string | null {
  if (!startIso || !endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatTimeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function buildChallengeClaim(original: string): string {
  const trimmed = original.trim();
  if (/above/i.test(trimmed)) return trimmed.replace(/above/gi, 'below');
  if (/below/i.test(trimmed)) return trimmed.replace(/below/gi, 'above');
  if (/has known security vulnerabilities/i.test(trimmed)) {
    return trimmed.replace(/has known security vulnerabilities/gi, 'has zero known security vulnerabilities');
  }
  if (/has zero known security vulnerabilities/i.test(trimmed)) {
    return trimmed.replace(/has zero known security vulnerabilities/gi, 'has known security vulnerabilities');
  }
  return `Counter-check: is it FALSE that ${trimmed}`;
}

export function verdictLabel(verdict: Verdict | null | undefined): string {
  switch (verdict) {
    case 'VERIFIED':
      return 'VERIFIED';
    case 'REFUTED':
      return 'REFUTED';
    case 'PARTIAL':
      return 'MIXED / PARTIAL';
    default:
      return 'UNVERIFIED';
  }
}

export function buildPlainTextReport(run: RunSummary, subClaims: SubClaimView[]): string {
  const lines: string[] = [
    `ProofLoop Verification Report — ${verdictLabel(run.overallVerdict)}`,
    `Claim: ${run.originalClaim}`,
    `Summary: ${run.summaryText ?? 'Completed'}`,
    `Stats: ${run.subClaimCount} claims | ${run.apisCalledCount} live API calls | ${run.retriesHealedCount} self-healed retries`,
    '',
  ];
  for (const sc of subClaims) {
    lines.push(`${sc.claimOrder}. [${sc.verdict ?? sc.status}] ${sc.claimText}`);
    if (sc.reason) lines.push(`   Finding: ${sc.reason}`);
    const cited = sc.sources.filter((s) => s.cited).map((s) => s.url);
    if (cited.length > 0) lines.push(`   Verified Sources: ${cited.join(', ')}`);
  }
  return lines.join('\n');
}

export function buildMarkdownReport(run: RunSummary, subClaims: SubClaimView[]): string {
  const lines: string[] = [
    `### ProofLoop Verdict: **${verdictLabel(run.overallVerdict)}**`,
    `> ${run.originalClaim}`,
    '',
    run.summaryText ?? '',
    '',
    `- **Statements checked:** ${run.subClaimCount}`,
    `- **Live API calls:** ${run.apisCalledCount}`,
    `- **Self-healed retries:** ${run.retriesHealedCount}`,
    '',
  ];
  for (const sc of subClaims) {
    lines.push(`#### ${sc.claimOrder}. ${sc.claimText} — \`${sc.verdict ?? sc.status}\``);
    if (sc.reason) lines.push(`${sc.reason}`);
    const cited = sc.sources.filter((s) => s.cited);
    if (cited.length > 0) {
      lines.push('');
      for (const s of cited) {
        lines.push(`- [${extractDomain(s.url)}](${s.url}) (\`${s.providerId}\`)`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function downloadJsonAudit(detail: RunDetail): void {
  const blob = new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `proofloop-audit-${detail.run.id.slice(0, 8)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}