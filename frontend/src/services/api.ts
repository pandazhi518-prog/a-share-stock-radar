import type {
  BatchEventsResponse,
  BatchSnapshotsResponse,
  StockAnalysisResponse,
  StockSearchItem,
} from '../types/stock';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const body = await resp.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore json parse errors
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export function fetchHealth() {
  return requestJson<{
    status: string;
    stateless: boolean;
    hithink_api_key_configured: boolean;
    base_url: string;
  }>('/api/health');
}

export function searchStocks(q: string, limit = 10) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return requestJson<StockSearchItem[]>(`/api/stocks/search?${params.toString()}`);
}

export function fetchStockAnalysis(code: string) {
  return requestJson<StockAnalysisResponse>(`/api/stocks/${encodeURIComponent(code)}/analysis`);
}

export function fetchBatchSnapshots(codes: string[]) {
  return requestJson<BatchSnapshotsResponse>('/api/stocks/snapshots/batch', {
    method: 'POST',
    body: JSON.stringify({ codes }),
  });
}

export function fetchBatchEvents(codes: string[]) {
  return requestJson<BatchEventsResponse>('/api/stocks/events/batch', {
    method: 'POST',
    body: JSON.stringify({ codes }),
  });
}
