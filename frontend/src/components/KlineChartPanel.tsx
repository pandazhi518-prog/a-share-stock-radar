import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import type { ChartOverlayLines, KlineBar, StockEvent } from '../types/stock';

interface KlineChartPanelProps {
  klines: KlineBar[];
  events: StockEvent[];
  overlays: ChartOverlayLines;
}

type RangeKey = '3M' | '6M' | '1Y' | '3Y' | '5Y';
type SubIndicator = 'macd' | 'rsi';

const RANGE_DAYS: Record<RangeKey, number> = {
  '3M': 65,
  '6M': 130,
  '1Y': 250,
  '3Y': 750,
  '5Y': 1300,
};

export const KlineChartPanel: React.FC<KlineChartPanelProps> = ({
  klines,
  events,
  overlays,
}) => {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const subContainerRef = useRef<HTMLDivElement | null>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const subChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const [range, setRange] = useState<RangeKey>('1Y');
  const [subIndicator, setSubIndicator] = useState<SubIndicator>('macd');
  const [showMA, setShowMA] = useState({ ma5: true, ma20: true, ma60: true });
  const [showSignals, setShowSignals] = useState(true);
  const [showEvents, setShowEvents] = useState(true);

  const [hoveredBar, setHoveredBar] = useState<KlineBar | null>(null);
  const [hoveredEvents, setHoveredEvents] = useState<StockEvent[]>([]);

  // Index bars & events by YYYY-MM-DD for O(1) crosshair tooltip lookup
  const barByDate = useMemo(() => {
    const map = new Map<string, KlineBar>();
    for (const b of klines) map.set(b.time, b);
    return map;
  }, [klines]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, StockEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  // Build main chart + sub chart whenever klines / toggle options change
  useEffect(() => {
    if (!mainContainerRef.current || !subContainerRef.current || klines.length === 0) {
      return;
    }

    const commonLayout = {
      background: { type: ColorType.Solid, color: '#0b0f19' },
      textColor: '#94a3b8',
      fontSize: 11,
    };

    const mainChart = createChart(mainContainerRef.current, {
      layout: commonLayout,
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#1f2937' },
      timeScale: { borderColor: '#1f2937', timeVisible: false },
      height: 360,
    });

    const subChart = createChart(subContainerRef.current, {
      layout: commonLayout,
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#1f2937' },
      timeScale: { borderColor: '#1f2937', visible: true },
      height: 120,
    });

    mainChartRef.current = mainChart;
    subChartRef.current = subChart;

    // A-share convention: Red up, Green down
    const candleSeries = mainChart.addSeries(CandlestickSeries, {
      upColor: '#ef4444',
      downColor: '#10b981',
      borderUpColor: '#ef4444',
      borderDownColor: '#10b981',
      wickUpColor: '#ef4444',
      wickDownColor: '#10b981',
    });
    candleSeriesRef.current = candleSeries;

    candleSeries.setData(
      klines.map((b) => ({
        time: b.time as Time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    // MA5 / MA20 / MA60 overlays
    if (showMA.ma5) {
      const s = mainChart.addSeries(LineSeries, {
        color: '#f59e0b',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s.setData(klines.filter((b) => b.ma5 != null).map((b) => ({ time: b.time as Time, value: b.ma5! })));
    }
    if (showMA.ma20) {
      const s = mainChart.addSeries(LineSeries, {
        color: '#38bdf8',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s.setData(klines.filter((b) => b.ma20 != null).map((b) => ({ time: b.time as Time, value: b.ma20! })));
    }
    if (showMA.ma60) {
      const s = mainChart.addSeries(LineSeries, {
        color: '#a855f7',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s.setData(klines.filter((b) => b.ma60 != null).map((b) => ({ time: b.time as Time, value: b.ma60! })));
    }

    // Build combined markers: Buy/Sell signals + Dynamic Events (增/减/购/会/息/解/绩)
    const markers: SeriesMarker<Time>[] = [];
    if (showSignals) {
      for (const b of klines) {
        if (b.signal === 'buy') {
          markers.push({
            time: b.time as Time,
            position: 'belowBar',
            color: '#ef4444',
            shape: 'arrowUp',
            text: '买',
          });
        } else if (b.signal === 'sell') {
          markers.push({
            time: b.time as Time,
            position: 'aboveBar',
            color: '#10b981',
            shape: 'arrowDown',
            text: '卖',
          });
        }
      }
    }

    if (showEvents) {
      const klineDateSet = new Set(klines.map((b) => b.time));
      for (const ev of events) {
        if (!klineDateSet.has(ev.date)) continue;
        const color =
          ev.sentiment === '风险'
            ? '#f43f5e'
            : ev.sentiment === '利好'
            ? '#f59e0b'
            : '#38bdf8';
        markers.push({
          time: ev.date as Time,
          position: ev.sentiment === '风险' ? 'aboveBar' : 'belowBar',
          color,
          shape: 'circle',
          text: ev.chart_badge,
        });
      }
    }

    markers.sort((a, b) => String(a.time).localeCompare(String(b.time)));
    createSeriesMarkers(candleSeries, markers);

    // Sub-chart: MACD or RSI(14)
    if (subIndicator === 'macd') {
      const histSeries = subChart.addSeries(HistogramSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
      });
      histSeries.setData(
        klines
          .filter((b) => b.macd_hist != null)
          .map((b) => ({
            time: b.time as Time,
            value: b.macd_hist!,
            color: b.macd_hist! >= 0 ? 'rgba(239,68,68,0.65)' : 'rgba(16,185,129,0.65)',
          }))
      );
      const difSeries = subChart.addSeries(LineSeries, {
        color: '#f59e0b',
        lineWidth: 1,
        priceLineVisible: false,
      });
      difSeries.setData(
        klines.filter((b) => b.macd_dif != null).map((b) => ({ time: b.time as Time, value: b.macd_dif! }))
      );
      const deaSeries = subChart.addSeries(LineSeries, {
        color: '#38bdf8',
        lineWidth: 1,
        priceLineVisible: false,
      });
      deaSeries.setData(
        klines.filter((b) => b.macd_dea != null).map((b) => ({ time: b.time as Time, value: b.macd_dea! }))
      );
    } else {
      const rsiSeries = subChart.addSeries(LineSeries, {
        color: '#a855f7',
        lineWidth: 2,
        priceLineVisible: false,
      });
      rsiSeries.setData(
        klines.filter((b) => b.rsi14 != null).map((b) => ({ time: b.time as Time, value: b.rsi14! }))
      );
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(239,68,68,0.5)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '超买70',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(16,185,129,0.5)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '超卖30',
      });
    }

    // Sync timeScale between mainChart and subChart
    let syncing = false;
    mainChart.timeScale().subscribeVisibleLogicalRangeChange((logicalRange) => {
      if (syncing || !logicalRange) return;
      syncing = true;
      subChart.timeScale().setVisibleLogicalRange(logicalRange);
      syncing = false;
    });
    subChart.timeScale().subscribeVisibleLogicalRangeChange((logicalRange) => {
      if (syncing || !logicalRange) return;
      syncing = true;
      mainChart.timeScale().setVisibleLogicalRange(logicalRange);
      syncing = false;
    });

    // Crosshair hover tooltip (OHLCV + Events on hovered date)
    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoveredBar(klines[klines.length - 1] ?? null);
        setHoveredEvents([]);
        return;
      }
      const dateStr = String(param.time);
      setHoveredBar(barByDate.get(dateStr) ?? null);
      setHoveredEvents(eventsByDate.get(dateStr) ?? []);
    });

    // Apply initial range zoom
    const total = klines.length;
    const barsToShow = RANGE_DAYS[range];
    mainChart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, total - barsToShow),
      to: total + 3,
    });

    // Responsive resize observer
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) {
          mainChart.applyOptions({ width: w });
          subChart.applyOptions({ width: w });
        }
      }
    });
    observer.observe(mainContainerRef.current);

    setHoveredBar(klines[klines.length - 1] ?? null);

    return () => {
      observer.disconnect();
      priceLinesRef.current = [];
      candleSeriesRef.current = null;
      mainChart.remove();
      subChart.remove();
    };
  }, [klines, events, showMA, showSignals, showEvents, subIndicator, barByDate, eventsByDate]);

  // Apply range changes without rebuilding the chart
  useEffect(() => {
    if (!mainChartRef.current || klines.length === 0) return;
    const total = klines.length;
    const barsToShow = RANGE_DAYS[range];
    mainChartRef.current.timeScale().setVisibleLogicalRange({
      from: Math.max(0, total - barsToShow),
      to: total + 3,
    });
  }, [range, klines.length]);

  // Sync Cost Line / Simulated Add-on Cost Line / T0 Buy & Sell Lines dynamically
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // ignore if already removed
      }
    }
    priceLinesRef.current = [];

    if (overlays.showCostLines && overlays.currentCostPrice && overlays.currentCostPrice > 0) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: overlays.currentCostPrice,
          color: '#f59e0b',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '持仓成本',
        })
      );
    }
    if (overlays.showCostLines && overlays.simulatedCostPrice && overlays.simulatedCostPrice > 0) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: overlays.simulatedCostPrice,
          color: '#38bdf8',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: '补仓后成本',
        })
      );
    }
    if (overlays.showT0Lines && overlays.t0BuyPrice && overlays.t0BuyPrice > 0) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: overlays.t0BuyPrice,
          color: '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'T0参考买',
        })
      );
    }
    if (overlays.showT0Lines && overlays.t0SellPrice && overlays.t0SellPrice > 0) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: overlays.t0SellPrice,
          color: '#f43f5e',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'T0参考卖',
        })
      );
    }
  }, [overlays, klines]);

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-[#0b0f19]">
      {/* Chart toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-1">
          {(['3M', '6M', '1Y', '3Y', '5Y'] as RangeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`rounded px-2 py-1 text-xs font-medium transition ${
                range === key
                  ? 'bg-sky-500/20 text-sky-400'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {key}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setShowMA((s) => ({ ...s, ma5: !s.ma5 }))}
            className={`rounded px-1.5 py-0.5 ${showMA.ma5 ? 'bg-amber-500/20 text-amber-400' : 'text-slate-500'}`}
          >
            MA5
          </button>
          <button
            type="button"
            onClick={() => setShowMA((s) => ({ ...s, ma20: !s.ma20 }))}
            className={`rounded px-1.5 py-0.5 ${showMA.ma20 ? 'bg-sky-500/20 text-sky-400' : 'text-slate-500'}`}
          >
            MA20
          </button>
          <button
            type="button"
            onClick={() => setShowMA((s) => ({ ...s, ma60: !s.ma60 }))}
            className={`rounded px-1.5 py-0.5 ${showMA.ma60 ? 'bg-purple-500/20 text-purple-400' : 'text-slate-500'}`}
          >
            MA60
          </button>
          <span className="text-slate-700">|</span>
          <button
            type="button"
            onClick={() => setShowSignals((v) => !v)}
            className={`rounded px-1.5 py-0.5 ${showSignals ? 'bg-red-500/15 text-red-300' : 'text-slate-500'}`}
          >
            买卖信号
          </button>
          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            className={`rounded px-1.5 py-0.5 ${showEvents ? 'bg-amber-500/15 text-amber-300' : 'text-slate-500'}`}
          >
            事件打点 (增/减/会/息)
          </button>
          <span className="text-slate-700">|</span>
          <button
            type="button"
            onClick={() => setSubIndicator('macd')}
            className={`rounded px-1.5 py-0.5 ${subIndicator === 'macd' ? 'bg-slate-700 text-slate-100' : 'text-slate-400'}`}
          >
            MACD
          </button>
          <button
            type="button"
            onClick={() => setSubIndicator('rsi')}
            className={`rounded px-1.5 py-0.5 ${subIndicator === 'rsi' ? 'bg-slate-700 text-slate-100' : 'text-slate-400'}`}
          >
            RSI(14)
          </button>
        </div>
      </div>

      {/* Live OHLCV + Indicator Legend bar */}
      {hoveredBar && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800/70 bg-[#0e1424] px-3 py-1.5 text-[11px] tabular-nums">
          <span className="font-medium text-slate-300">{hoveredBar.time}</span>
          <span>开 <strong className="text-slate-100">{hoveredBar.open.toFixed(2)}</strong></span>
          <span>高 <strong className="text-red-400">{hoveredBar.high.toFixed(2)}</strong></span>
          <span>低 <strong className="text-emerald-400">{hoveredBar.low.toFixed(2)}</strong></span>
          <span>收 <strong className="text-slate-100">{hoveredBar.close.toFixed(2)}</strong></span>
          {hoveredBar.ma5 != null && <span className="text-amber-400">MA5 {hoveredBar.ma5.toFixed(2)}</span>}
          {hoveredBar.ma20 != null && <span className="text-sky-400">MA20 {hoveredBar.ma20.toFixed(2)}</span>}
          {hoveredBar.ma60 != null && <span className="text-purple-400">MA60 {hoveredBar.ma60.toFixed(2)}</span>}
          {hoveredBar.rsi14 != null && <span className="text-slate-300">RSI14 {hoveredBar.rsi14.toFixed(1)}</span>}
          {hoveredBar.atr20 != null && <span className="text-cyan-400">ATR20 {hoveredBar.atr20.toFixed(2)}</span>}
        </div>
      )}

      {/* Main K-line canvas + Floating Event Hover Card */}
      <div className="relative w-full">
        <div ref={mainContainerRef} className="w-full" />

        {hoveredEvents.length > 0 && (
          <div className="pointer-events-none absolute left-3 top-3 z-20 max-w-md space-y-1.5 rounded-lg border border-slate-700 bg-[#111827]/95 p-3 shadow-2xl backdrop-blur">
            <div className="text-[11px] font-semibold text-sky-400">
              {hoveredEvents[0].date} 历史动态事件 ({hoveredEvents.length})
            </div>
            {hoveredEvents.map((ev) => (
              <div key={ev.id} className="border-t border-slate-800 pt-1.5 first:border-t-0 first:pt-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ev.sentiment === '风险'
                        ? 'bg-red-500/20 text-red-400'
                        : ev.sentiment === '利好'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {ev.chart_badge} · {ev.sentiment}
                  </span>
                  <span className="text-xs font-medium text-slate-100">{ev.title}</span>
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{ev.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Synchronized Sub-chart */}
      <div className="border-t border-slate-800/80">
        <div ref={subContainerRef} className="w-full" />
      </div>
    </div>
  );
};
