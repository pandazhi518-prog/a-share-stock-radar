import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Plus,
  Search,
  Star,
  Trash2,
  Edit3,
  X,
} from 'lucide-react';
import { searchStocks } from '../services/api';
import type {
  PortfolioPosition,
  StockSearchItem,
  StockSnapshot,
  WatchlistItem,
} from '../types/stock';

interface LeftSidebarProps {
  selectedCode: string;
  onSelectStock: (code: string) => void;
  watchlist: WatchlistItem[];
  portfolio: PortfolioPosition[];
  snapshots: Record<string, StockSnapshot>;
  unreadByCode: Record<string, number>;
  onAddWatchlist: (item: WatchlistItem) => void;
  onRemoveWatchlist: (code: string) => void;
  onUpsertPosition: (pos: PortfolioPosition) => void;
  onDeletePosition: (code: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  selectedCode,
  onSelectStock,
  watchlist,
  portfolio,
  snapshots,
  unreadByCode,
  onAddWatchlist,
  onRemoveWatchlist,
  onUpsertPosition,
  onDeletePosition,
}) => {
  const [activeTab, setActiveTab] = useState<'portfolio' | 'watchlist'>('portfolio');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchItem[]>([]);
  const [searching, setSearching] = useState(false);

  // Position editor modal state
  const [editingPos, setEditingPos] = useState<{
    code: string;
    name: string;
    costPrice: string;
    shares: string;
  } | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchStocks(trimmed, 8);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const portfolioMap = new Map(portfolio.map((p) => [p.code, p]));

  const totalMarketValue = portfolio.reduce((acc, p) => {
    const price = snapshots[p.code]?.price ?? p.costPrice;
    return acc + price * p.shares;
  }, 0);
  const totalCostValue = portfolio.reduce((acc, p) => acc + p.costPrice * p.shares, 0);
  const totalPnl = totalMarketValue - totalCostValue;
  const totalPnlPct = totalCostValue > 0 ? (totalPnl / totalCostValue) * 100 : 0;

  const openPositionEditor = (code: string, name: string) => {
    const existing = portfolioMap.get(code);
    const snapPrice = snapshots[code]?.price;
    setEditingPos({
      code,
      name,
      costPrice: existing ? String(existing.costPrice) : snapPrice ? String(snapPrice) : '',
      shares: existing ? String(existing.shares) : '100',
    });
  };

  const handleSavePosition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPos) return;
    const cost = parseFloat(editingPos.costPrice);
    const shares = parseInt(editingPos.shares, 10);
    if (!editingPos.code || Number.isNaN(cost) || cost <= 0 || Number.isNaN(shares) || shares <= 0) {
      return;
    }
    onUpsertPosition({
      code: editingPos.code,
      name: editingPos.name,
      costPrice: cost,
      shares,
    });
    onAddWatchlist({ code: editingPos.code, name: editingPos.name });
    setEditingPos(null);
  };

  const renderChangeColor = (val: number) => {
    if (val > 0) return 'text-red-400';
    if (val < 0) return 'text-emerald-400';
    return 'text-slate-400';
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-800 bg-[#111827]">
      {/* Search box */}
      <div className="relative border-b border-slate-800 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索代码或名称 (如 600519)"
            className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] py-2 pl-8 pr-8 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-200"
              aria-label="清除搜索"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Search dropdown */}
        {(searchResults.length > 0 || searching) && (
          <div className="absolute left-3 right-3 top-14 z-30 max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-[#161f30] shadow-xl">
            {searching ? (
              <div className="p-3 text-center text-xs text-slate-400">正在搜索 A 股...</div>
            ) : (
              searchResults.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center justify-between border-b border-slate-800/70 px-3 py-2 last:border-b-0 hover:bg-slate-800/70"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onAddWatchlist({ code: item.code, name: item.name });
                      onSelectStock(item.code);
                      setQuery('');
                      setSearchResults([]);
                    }}
                    className="flex flex-1 flex-col text-left"
                  >
                    <span className="text-xs font-medium text-slate-100">{item.name}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">{item.code}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openPositionEditor(item.code, item.name);
                      setQuery('');
                      setSearchResults([]);
                    }}
                    className="rounded bg-sky-500/15 px-2 py-1 text-[11px] text-sky-400 hover:bg-sky-500/25"
                  >
                    + 记持仓
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Tabs: Portfolio / Watchlist */}
      <div className="grid grid-cols-2 border-b border-slate-800 bg-[#0d1322] p-1">
        <button
          type="button"
          onClick={() => setActiveTab('portfolio')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            activeTab === 'portfolio'
              ? 'bg-slate-800 text-sky-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Briefcase className="h-3.5 w-3.5" />
          持仓股 ({portfolio.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('watchlist')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            activeTab === 'watchlist'
              ? 'bg-slate-800 text-amber-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Star className="h-3.5 w-3.5" />
          自选股 ({watchlist.length})
        </button>
      </div>

      {/* Portfolio summary card */}
      {activeTab === 'portfolio' && (
        <div className="border-b border-slate-800 bg-[#0f1626] px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>本地持仓总市值 (localStorage)</span>
            <span className="tabular-nums text-slate-200">
              ¥{totalMarketValue.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="text-slate-400">持仓浮盈</span>
            <span className={`font-semibold tabular-nums ${renderChangeColor(totalPnl)}`}>
              {totalPnl >= 0 ? '+' : ''}
              {totalPnl.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} (
              {totalPnlPct >= 0 ? '+' : ''}
              {totalPnlPct.toFixed(2)}%)
            </span>
          </div>
        </div>
      )}

      {/* Stock list */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
        {activeTab === 'portfolio' ? (
          portfolio.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              暂无持仓记录，搜索股票点击「+ 记持仓」添加
            </div>
          ) : (
            portfolio.map((pos) => {
              const snap = snapshots[pos.code];
              const price = snap?.price ?? pos.costPrice;
              const changePct = snap?.change_pct ?? 0;
              const pnl = (price - pos.costPrice) * pos.shares;
              const pnlPct = pos.costPrice > 0 ? ((price - pos.costPrice) / pos.costPrice) * 100 : 0;
              const unread = unreadByCode[pos.code] ?? 0;
              const isSelected = selectedCode === pos.code;

              return (
                <div
                  key={pos.code}
                  onClick={() => onSelectStock(pos.code)}
                  className={`group cursor-pointer px-3 py-2.5 transition ${
                    isSelected
                      ? 'bg-sky-500/10 border-l-2 border-l-sky-400'
                      : 'hover:bg-slate-800/50 border-l-2 border-l-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate text-sm font-semibold text-slate-100">
                        {snap?.name || pos.name}
                      </span>
                      {unread > 0 && (
                        <span
                          title={`${unread} 条未读重要动态`}
                          className="relative flex h-2 w-2 shrink-0"
                        >
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                        </span>
                      )}
                    </div>
                    <div className="text-right tabular-nums">
                      <div className={`text-sm font-semibold ${renderChangeColor(changePct)}`}>
                        {price.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-400">
                      {pos.code} · {pos.shares}股
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        changePct > 0
                          ? 'bg-red-500/15 text-red-400'
                          : changePct < 0
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-700/50 text-slate-300'
                      }`}
                    >
                      {changePct >= 0 ? '+' : ''}
                      {changePct.toFixed(2)}%
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                    <span>成本 {pos.costPrice.toFixed(2)}</span>
                    <div className="flex items-center gap-2">
                      <span className={renderChangeColor(pnl)}>
                        {pnl >= 0 ? '+' : ''}
                        {pnlPct.toFixed(1)}%
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPositionEditor(pos.code, snap?.name || pos.name);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-sky-400 transition"
                        title="编辑持仓"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePosition(pos.code);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 transition"
                        title="删除持仓"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )
        ) : (
          watchlist.map((item) => {
            const snap = snapshots[item.code];
            const price = snap?.price;
            const changePct = snap?.change_pct ?? 0;
            const unread = unreadByCode[item.code] ?? 0;
            const isHeld = portfolioMap.has(item.code);
            const isSelected = selectedCode === item.code;

            return (
              <div
                key={item.code}
                onClick={() => onSelectStock(item.code)}
                className={`group cursor-pointer px-3 py-2.5 transition ${
                  isSelected
                    ? 'bg-sky-500/10 border-l-2 border-l-sky-400'
                    : 'hover:bg-slate-800/50 border-l-2 border-l-transparent'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-sm font-semibold text-slate-100">
                      {snap?.name || item.name}
                    </span>
                    {isHeld && (
                      <span className="rounded bg-sky-500/15 px-1 py-0.5 text-[10px] text-sky-400">
                        持
                      </span>
                    )}
                    {unread > 0 && (
                      <span
                        title={`${unread} 条未读重要动态`}
                        className="inline-flex h-2 w-2 shrink-0 rounded-full bg-red-500"
                      />
                    )}
                  </div>
                  <span className={`text-sm font-semibold tabular-nums ${renderChangeColor(changePct)}`}>
                    {price !== undefined ? price.toFixed(2) : '--'}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-slate-400">{item.code}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        changePct > 0
                          ? 'bg-red-500/15 text-red-400'
                          : changePct < 0
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-700/50 text-slate-300'
                      }`}
                    >
                      {changePct >= 0 ? '+' : ''}
                      {changePct.toFixed(2)}%
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openPositionEditor(item.code, snap?.name || item.name);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-sky-400 transition"
                      title="加入/编辑持仓"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    {watchlist.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveWatchlist(item.code);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 transition"
                        title="移出自选"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add/Edit Position Modal */}
      {editingPos && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="编辑本地持仓"
        >
          <form
            onSubmit={handleSavePosition}
            className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#161f30] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {editingPos.name} ({editingPos.code})
                </h3>
                <p className="text-[11px] text-slate-400">持仓仅保存于当前浏览器 localStorage</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">持仓成本价 (元)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={editingPos.costPrice}
                  onChange={(e) => setEditingPos({ ...editingPos, costPrice: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">持仓股数 (股)</label>
                <input
                  type="number"
                  step="100"
                  min="100"
                  required
                  value={editingPos.shares}
                  onChange={(e) => setEditingPos({ ...editingPos, shares: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                保存持仓
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
};
