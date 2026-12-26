import React, { useMemo, useState } from 'react';
import { Radar, Calendar, Filter } from 'lucide-react';
import type { EventCategory, SentimentTag, StockEvent } from '../types/stock';

interface EventsRadarPanelProps {
  portfolioEvents: StockEvent[];
  currentStockEvents: StockEvent[];
  currentStockName: string;
  loadingRadar: boolean;
  onSelectStock: (code: string) => void;
}

const CATEGORY_OPTIONS: { value: 'all' | EventCategory; label: string }[] = [
  { value: 'all', label: '全部类型' },
  { value: 'insider_buyback', label: '增减持/回购' },
  { value: 'shareholder_meeting', label: '股东大会' },
  { value: 'dividend', label: '分红除权' },
  { value: 'lockup_unlock', label: '限售解禁' },
  { value: 'earnings', label: '业绩/财报' },
];

const SENTIMENT_OPTIONS: { value: 'all' | SentimentTag; label: string }[] = [
  { value: 'all', label: '全部等级' },
  { value: '风险', label: '风险' },
  { value: '利好', label: '利好' },
  { value: '中性', label: '中性' },
];

export const EventsRadarPanel: React.FC<EventsRadarPanelProps> = ({
  portfolioEvents,
  currentStockEvents,
  currentStockName,
  loadingRadar,
  onSelectStock,
}) => {
  const [tab, setTab] = useState<'radar' | 'current'>('radar');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EventCategory>('all');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | SentimentTag>('all');

  const sourceList = tab === 'radar' ? portfolioEvents : currentStockEvents;

  const filtered = useMemo(() => {
    return sourceList.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (sentimentFilter !== 'all' && ev.sentiment !== sentimentFilter) return false;
      return true;
    });
  }, [sourceList, categoryFilter, sentimentFilter]);

  return (
    <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827]">
      {/* Tab Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('radar')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'radar'
                ? 'bg-sky-500/20 text-sky-400'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Radar className="h-3.5 w-3.5" />
            持股动态雷达 ({portfolioEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('current')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'current'
                ? 'bg-sky-500/20 text-sky-400'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            {currentStockName || '当前个股'}事件 ({currentStockEvents.length})
          </button>
        </div>

        {/* Category & Risk Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-slate-500" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | EventCategory)}
            className="rounded-md border border-slate-700 bg-[#0b0f19] px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-md border border-slate-700 bg-[#0b0f19] p-0.5">
            {SENTIMENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSentimentFilter(opt.value)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                  sentimentFilter === opt.value
                    ? opt.value === '风险'
                      ? 'bg-red-500/25 text-red-300'
                      : opt.value === '利好'
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-slate-700 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Event Feed */}
      <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
        {loadingRadar && tab === 'radar' ? (
          <div className="p-6 text-center text-xs text-slate-400">正在并发聚合所有持仓股最新动态...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            当前筛选条件下暂无动态事件
          </div>
        ) : (
          filtered.map((ev) => (
            <div
              key={ev.id}
              onClick={() => onSelectStock(ev.code)}
              className="flex cursor-pointer items-start gap-3 px-4 py-2.5 transition hover:bg-slate-800/50"
            >
              {/* Single-char badge */}
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                  ev.sentiment === '风险'
                    ? 'bg-red-500/20 text-red-400 ring-1 ring-red-500/30'
                    : ev.sentiment === '利好'
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                    : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                }`}
              >
                {ev.chart_badge}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-200">
                    {ev.stock_name}
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">{ev.code}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      ev.sentiment === '风险'
                        ? 'bg-red-500/20 text-red-400'
                        : ev.sentiment === '利好'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    【{ev.sentiment}】
                  </span>
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {ev.sub_type}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-400 tabular-nums">{ev.date}</span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-100">{ev.title}</div>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{ev.summary}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
