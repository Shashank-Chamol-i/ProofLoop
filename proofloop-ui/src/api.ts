import type { HealthResponse, RunDetail, RunSummary } from './types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:9990').replace(/\/+$/, '');

export async function checkProduckHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/v1/health/produck`);
  return (await res.json()) as HealthResponse;
}

export async function startVerification(claim: string): Promise<{ runId: string; status: string }> {
  const res = await fetch(`${API_BASE}/api/v1/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claim }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as { runId: string; status: string };
}

export async function fetchRunDetail(runId: string): Promise<RunDetail> {
  const res = await fetch(`${API_BASE}/api/v1/verify/${runId}`);
  if (!res.ok) {
    throw new Error(`Could not load run (${res.status})`);
  }
  return (await res.json()) as RunDetail;
}

export async function fetchRecentRuns(): Promise<RunSummary[]> {
  const res = await fetch(`${API_BASE}/api/v1/runs`);
  if (!res.ok) {
    throw new Error(`Could not load runs (${res.status})`);
  }
  return (await res.json()) as RunSummary[];
}

export function buildStreamUrl(runId: string): string {
  return `${API_BASE}/api/v1/verify/${runId}/stream`;
}