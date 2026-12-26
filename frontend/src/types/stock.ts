export type EventCategory =
  | 'insider_buyback'
  | 'shareholder_meeting'
  | 'dividend'
  | 'lockup_unlock'
  | 'earnings';

export type SentimentTag = '利好' | '中性' | '风险';

export interface StockSearchItem {
  code: string;
  name: string;
  market: string;
}

export interface StockSnapshot {
  code: string;
  name: string;
  price: number;
  prev_close: number;
  open: number;
  high: number;
  low: number;
  change: number;
  change_pct: number;
  volume: number;
  amount: number;
  turnover_rate?: number | null;
  timestamp: string;
}

export interface KlineBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  amount?: number | null;
  ma5?: number | null;
  ma20?: number | null;
  ma60?: number | null;
  macd_dif?: number | null;
  macd_dea?: number | null;
  macd_hist?: number | null;
  rsi14?: number | null;
  atr20?: number | null;
  signal?: 'buy' | 'sell' | null;
}

export interface TechnicalSummary {
  latest_ma5?: number | null;
  latest_ma20?: number | null;
  latest_ma60?: number | null;
  latest_rsi14?: number | null;
  latest_atr20?: number | null;
  latest_macd_dif?: number | null;
  latest_macd_dea?: number | null;
  latest_macd_hist?: number | null;
  support_level: number;
  resistance_level: number;
  pivot_price: number;
  recent_20d_low: number;
  recent_20d_high: number;
}

export interface StockEvent {
  id: string;
  code: string;
  stock_name: string;
  date: string;
  title: string;
  summary: string;
  category: EventCategory;
  category_label: string;
  sub_type: string;
  chart_badge: string;
  sentiment: SentimentTag;
  is_high_volatility: boolean;
  source: string;
}

export interface StockAnalysisResponse {
  code: string;
  name: string;
  data_source: 'hithink' | 'demo';
  snapshot: StockSnapshot;
  klines: KlineBar[];
  technicals: TechnicalSummary;
  events: StockEvent[];
  has_recent_7d_risk: boolean;
  recent_7d_risk_events: StockEvent[];
  generated_at: string;
}

export interface BatchSnapshotsResponse {
  data_source: 'hithink' | 'demo';
  snapshots: StockSnapshot[];
  generated_at: string;
}

export interface BatchEventsResponse {
  data_source: 'hithink' | 'demo';
  events: StockEvent[];
  unread_counts: Record<string, number>;
  generated_at: string;
}

export interface PortfolioPosition {
  code: string;
  name: string;
  costPrice: number;
  shares: number;
}

export interface WatchlistItem {
  code: string;
  name: string;
}

export interface ChartOverlayLines {
  showCostLines: boolean;
  currentCostPrice?: number | null;
  simulatedCostPrice?: number | null;
  showT0Lines: boolean;
  t0BuyPrice?: number | null;
  t0SellPrice?: number | null;
}
