import type { PortfolioPosition, WatchlistItem } from '../types/stock';

const KEYS = {
  PORTFOLIO: 'ashare_analyzer_portfolio_v1',
  WATCHLIST: 'ashare_analyzer_watchlist_v1',
  READ_EVENTS: 'ashare_analyzer_read_events_v1',
} as const;

const DEFAULT_PORTFOLIO: PortfolioPosition[] = [
  { code: '600519.SH', name: '贵州茅台', costPrice: 1620.0, shares: 100 },
  { code: '300750.SZ', name: '宁德时代', costPrice: 256.8, shares: 400 },
  { code: '601318.SH', name: '中国平安', costPrice: 52.4, shares: 1000 },
];

const DEFAULT_WATCHLIST: WatchlistItem[] = [
  { code: '600519.SH', name: '贵州茅台' },
  { code: '300750.SZ', name: '宁德时代' },
  { code: '601318.SH', name: '中国平安' },
  { code: '002594.SZ', name: '比亚迪' },
  { code: '688981.SH', name: '中芯国际' },
  { code: '000001.SZ', name: '平安银行' },
];

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function loadPortfolio(): PortfolioPosition[] {
  return safeRead<PortfolioPosition[]>(KEYS.PORTFOLIO, DEFAULT_PORTFOLIO);
}

export function savePortfolio(items: PortfolioPosition[]): void {
  safeWrite(KEYS.PORTFOLIO, items);
}

export function loadWatchlist(): WatchlistItem[] {
  return safeRead<WatchlistItem[]>(KEYS.WATCHLIST, DEFAULT_WATCHLIST);
}

export function saveWatchlist(items: WatchlistItem[]): void {
  safeWrite(KEYS.WATCHLIST, items);
}

export function loadReadEventIds(): Set<string> {
  const arr = safeRead<string[]>(KEYS.READ_EVENTS, []);
  return new Set(arr);
}

export function saveReadEventIds(ids: Set<string>): void {
  safeWrite(KEYS.READ_EVENTS, Array.from(ids).slice(-500));
}
