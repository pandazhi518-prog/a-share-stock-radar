import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, Radio } from 'lucide-react';
import { LeftSidebar } from './components/LeftSidebar';
import { KlineChartPanel } from './components/KlineChartPanel';
import { EventsRadarPanel } from './components/EventsRadarPanel';
import { RightToolPanel } from './components/RightToolPanel';
import {
  fetchBatchEvents,
  fetchBatchSnapshots,
  fetchStockAnalysis,
} from './services/api';
import type {
  ChartOverlayLines,
  PortfolioPosition,
  StockAnalysisResponse,
  StockEvent,
  StockSnapshot,
  WatchlistItem,
} from './types/stock';
import {
  loadPortfolio,
  loadReadEventIds,
  loadWatchlist,
  savePortfolio,
  saveReadEventIds,
  saveWatchlist,
} from './utils/storage';

export function App() {
  const [portfolio, setPortfolio] = useState<PortfolioPosition[]>(() => loadPortfolio());
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() => loadWatchlist());
  const [readEventIds, setReadEventIds] = useState<Set<string>>(() => loadReadEventIds());

  const [selectedCode, setSelectedCode] = useState<string>(
    () => portfolio[0]?.code ?? watchlist[0]?.code ?? '600519.SH'
  );

  const [analysis, setAnalysis] = useState<StockAnalysisResponse | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [snapshots, setSnapshots] = useState<Record<string, StockSnapshot>>({});
  const [portfolioEvents, setPortfolioEvents] = useState<StockEvent[]>([]);
  const [loadingRadar, setLoadingRadar] = useState(false);

  const [overlays, setOverlays] = useState<ChartOverlayLines>({
    showCostLines: true,
    showT0Lines: true,
  });

  // Persist portfolio & watchlist strictly to browser localStorage
  useEffect(() => {
    savePortfolio(portfolio);
  }, [portfolio]);

  useEffect(() => {
    saveWatchlist(watchlist);
  }, [watchlist]);

  useEffect(() => {
    saveReadEventIds(readEventIds);
  }, [readEventIds]);

  const allTrackedCodes = useMemo(() => {
    const set = new Set<string>();
    for (const p of portfolio) set.add(p.code);
    for (const w of watchlist) set.add(w.code);
    if (selectedCode) set.add(selectedCode);
    return Array.from(set);
  }, [portfolio, watchlist, selectedCode]);

  const portfolioCodes = useMemo(() => portfolio.map((p) => p.code), [portfolio]);

  // Fetch main 5Y K-line + indicators + events for selected stock
  const loadSelectedAnalysis = useCallback(async (code: string) => {
    setLoadingAnalysis(true);
    setErrorMsg(null);
    try {
      const data = await fetchStockAnalysis(code);
      setAnalysis(data);
      setSnapshots((prev) => ({ ...prev, [data.code]: data.snapshot }));
      // Mark current stock's events as read when opened
      setReadEventIds((prev) => {
        const next = new Set(prev);
        for (const ev of data.events) next.add(ev.id);
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '数据加载失败');
    } finally {
      setLoadingAnalysis(false);
    }
  }, []);

  useEffect(() => {
    loadSelectedAnalysis(selectedCode);
  }, [selectedCode, loadSelectedAnalysis]);

  // Batch fetch real-time snapshots for all watchlist + portfolio stocks
  const loadAllSnapshots = useCallback(async () => {
    if (allTrackedCodes.length === 0) return;
    try {
      const res = await fetchBatchSnapshots(allTrackedCodes);
      setSnapshots((prev) => {
        const next = { ...prev };
        for (const snap of res.snapshots) next[snap.code] = snap;
        return next;
      });
    } catch {
      // keep existing snapshots on transient network errors
    }
  }, [allTrackedCodes]);

  useEffect(() => {
    loadAllSnapshots();
    const timer = window.setInterval(loadAllSnapshots, 30000);
    return () => window.clearInterval(timer);
  }, [loadAllSnapshots]);

  // Batch aggregate events for all portfolio stocks (持股动态雷达)
  const loadPortfolioRadar = useCallback(async () => {
    const codes = portfolioCodes.length > 0 ? portfolioCodes : allTrackedCodes;
    if (codes.length === 0) {
      setPortfolioEvents([]);
      return;
    }
    setLoadingRadar(true);
    try {
      const res = await fetchBatchEvents(codes);
      setPortfolioEvents(res.events);
    } catch {
      // ignore transient error
    } finally {
      setLoadingRadar(false);
    }
  }, [portfolioCodes, allTrackedCodes]);

  useEffect(() => {
    loadPortfolioRadar();
  }, [loadPortfolioRadar]);

  // Compute unread important events per stock (using localStorage readEventIds)
  const unreadByCode = useMemo(() => {
    const counts: Record<string, number> = {};
    const now = Date.now();
    const fourteenDaysMs = 14 * 24 * 3600 * 1000;
    for (const ev of portfolioEvents) {
      if (readEventIds.has(ev.id)) continue;
      if (ev.sentiment === '中性' && !ev.is_high_volatility) continue;
      const evMs = Date.parse(ev.date);
      if (!Number.isNaN(evMs) && Math.abs(now - evMs) <= fourteenDaysMs) {
        counts[ev.code] = (counts[ev.code] ?? 0) + 1;
      }
    }
    return counts;
  }, [portfolioEvents, readEventIds]);

  const handleAddWatchlist = useCallback((item: WatchlistItem) => {
    setWatchlist((prev) => (prev.some((w) => w.code === item.code) ? prev : [item, ...prev]));
  }, []);

  const handleRemoveWatchlist = useCallback((code: string) => {
    setWatchlist((prev) => prev.filter((w) => w.code !== code));
  }, []);

  const handleUpsertPosition = useCallback((pos: PortfolioPosition) => {
    setPortfolio((prev) => {
      const idx = prev.findIndex((p) => p.code === pos.code);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = pos;
        return next;
      }
      return [pos, ...prev];
    });
  }, []);

  const handleDeletePosition = useCallback((code: string) => {
    setPortfolio((prev) => prev.filter((p) => p.code !== code));
  }, []);

  const currentPosition = useMemo(
    () => portfolio.find((p) => p.code === selectedCode),
    [portfolio, selectedCode]
  );

  const snap = analysis?.snapshot;
  const priceColor =
    snap && snap.change > 0
      ? 'text-red-400'
      : snap && snap.change < 0
      ? 'text-emerald-400'
      : 'text-slate-200';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0f19] text-slate-100">
      {/* Top Terminal Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-[#0e1424] px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
            <h1 className="text-sm font-bold tracking-wide text-slate-100">
              A股多维实时分析终端
            </h1>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/60 px-2.5 py-0.5 text-[11px] text-slate-300">
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
            纯无状态后端 · 持仓仅存浏览器 localStorage
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {analysis && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                analysis.data_source === 'hithink'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
              title={
                analysis.data_source === 'hithink'
                  ? '已连接同花顺实时接口'
                  : '未检测到 HITHINK_FINANCE_API_KEY，当前使用内存模拟数据演示'
              }
            >
              <Radio className="h-3 w-3" />
              {analysis.data_source === 'hithink' ? '同花顺实时数据' : '模拟演示模式 (未配API Key)'}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              loadSelectedAnalysis(selectedCode);
              loadAllSnapshots();
              loadPortfolioRadar();
            }}
            disabled={loadingAnalysis}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAnalysis ? 'animate-spin' : ''}`} />
            刷新实时数据
          </button>
        </div>
      </header>

      {/* Main 3-Column Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <LeftSidebar
          selectedCode={selectedCode}
          onSelectStock={setSelectedCode}
          watchlist={watchlist}
          portfolio={portfolio}
          snapshots={snapshots}
          unreadByCode={unreadByCode}
          onAddWatchlist={handleAddWatchlist}
          onRemoveWatchlist={handleRemoveWatchlist}
          onUpsertPosition={handleUpsertPosition}
          onDeletePosition={handleDeletePosition}
        />

        {/* Center Main Workspace */}
        <main className="flex flex-1 flex-col min-w-0 overflow-y-auto p-3.5 space-y-3.5">
          {/* Stock Real-time Quote Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] px-4 py-3">
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-bold text-white">
                {snap?.name ?? selectedCode}
              </h2>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                {analysis?.code ?? selectedCode}
              </span>
              {snap && (
                <div className={`flex items-baseline gap-2 tabular-nums ${priceColor}`}>
                  <span className="text-2xl font-bold">{snap.price.toFixed(2)}</span>
                  <span className="text-xs font-semibold">
                    {snap.change >= 0 ? '+' : ''}
                    {snap.change.toFixed(2)} ({snap.change_pct >= 0 ? '+' : ''}
                    {snap.change_pct.toFixed(2)}%)
                  </span>
                </div>
              )}
            </div>

            {snap && analysis && (
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 tabular-nums">
                <div>
                  今开 <span className="text-slate-200 font-medium">{snap.open.toFixed(2)}</span>
                </div>
                <div>
                  最高 <span className="text-red-400 font-medium">{snap.high.toFixed(2)}</span>
                </div>
                <div>
                  最低 <span className="text-emerald-400 font-medium">{snap.low.toFixed(2)}</span>
                </div>
                <div>
                  ATR20{' '}
                  <span className="text-cyan-400 font-medium">
                    {analysis.technicals.latest_atr20?.toFixed(2) ?? '--'}
                  </span>
                </div>
                <div>
                  RSI14{' '}
                  <span className="text-purple-400 font-medium">
                    {analysis.technicals.latest_rsi14?.toFixed(1) ?? '--'}
                  </span>
                </div>
                {snap.turnover_rate != null && (
                  <div>
                    换手 <span className="text-slate-200 font-medium">{snap.turnover_rate}%</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-2.5 text-xs text-red-300">
              请求后端失败：{errorMsg}
            </div>
          )}

          {/* 5-Year Interactive K-line Chart */}
          {analysis ? (
            <KlineChartPanel
              klines={analysis.klines}
              events={analysis.events}
              overlays={overlays}
            />
          ) : (
            <div className="flex h-[480px] items-center justify-center rounded-xl border border-slate-800 bg-[#111827] text-xs text-slate-400">
              正在并发拉取 5 年前复权日线与多维事件数据...
            </div>
          )}

          {/* Bottom Portfolio Events Radar & Stock Events */}
          <EventsRadarPanel
            portfolioEvents={portfolioEvents}
            currentStockEvents={analysis?.events ?? []}
            currentStockName={analysis?.name ?? selectedCode}
            loadingRadar={loadingRadar}
            onSelectStock={setSelectedCode}
          />
        </main>

        {/* Right Tool Panel: Risk Alert + Add-on Calculator + T0 Engine */}
        <RightToolPanel
          analysis={analysis}
          position={currentPosition}
          onSavePosition={handleUpsertPosition}
          onOverlayChange={setOverlays}
        />
      </div>
    </div>
  );
}

export default App;
