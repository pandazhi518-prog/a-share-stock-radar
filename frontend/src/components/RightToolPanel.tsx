import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Activity,
  Eye,
  EyeOff,
  Save,
} from 'lucide-react';
import type {
  ChartOverlayLines,
  PortfolioPosition,
  StockAnalysisResponse,
} from '../types/stock';
import {
  DEFAULT_ASHARE_FEES,
  calculateAddonByAmount,
  calculateAddonByTargetCost,
  calculateT0Engine,
} from '../utils/calculators';

interface RightToolPanelProps {
  analysis: StockAnalysisResponse | null;
  position: PortfolioPosition | undefined;
  onSavePosition: (pos: PortfolioPosition) => void;
  onOverlayChange: (overlays: ChartOverlayLines) => void;
}

export const RightToolPanel: React.FC<RightToolPanelProps> = ({
  analysis,
  position,
  onSavePosition,
  onOverlayChange,
}) => {
  const [toolTab, setToolTab] = useState<'addon' | 't0'>('addon');

  // Add-on calculator state
  const [addonMode, setAddonMode] = useState<'amount' | 'target'>('amount');
  const [costPriceInput, setCostPriceInput] = useState('');
  const [sharesInput, setSharesInput] = useState('100');
  const [addPriceInput, setAddPriceInput] = useState('');
  const [budgetInput, setBudgetInput] = useState('20000');
  const [targetCostInput, setTargetCostInput] = useState('');
  const [showCostLines, setShowCostLines] = useState(true);

  // T0 engine state
  const [t0SharesInput, setT0SharesInput] = useState('200');
  const [atrMultiplier, setAtrMultiplier] = useState(0.55);
  const [commissionBp, setCommissionBp] = useState('2.5'); // 万2.5
  const [showT0Lines, setShowT0Lines] = useState(true);

  const currentPrice = analysis?.snapshot.price ?? 0;
  const atr20 = analysis?.technicals.latest_atr20 ?? currentPrice * 0.02;
  const supportLevel = analysis?.technicals.support_level ?? currentPrice * 0.98;
  const resistanceLevel = analysis?.technicals.resistance_level ?? currentPrice * 1.02;

  // Sync defaults when switching stock or updating localStorage position
  useEffect(() => {
    if (!analysis) return;
    const price = analysis.snapshot.price;
    const cPrice = position?.costPrice ?? Number((price * 1.06).toFixed(2));
    const cShares = position?.shares ?? 200;

    setCostPriceInput(cPrice.toFixed(2));
    setSharesInput(String(cShares));
    setAddPriceInput(price.toFixed(2));
    setTargetCostInput(Number(((cPrice + price) / 2).toFixed(2)).toFixed(2));
    setT0SharesInput(String(Math.max(100, Math.min(cShares, 500))));
  }, [analysis?.code, position?.costPrice, position?.shares]);

  const parsedCost = parseFloat(costPriceInput) || 0;
  const parsedShares = parseInt(sharesInput, 10) || 0;
  const parsedAddPrice = parseFloat(addPriceInput) || currentPrice;
  const parsedBudget = parseFloat(budgetInput) || 0;
  const parsedTargetCost = parseFloat(targetCostInput) || 0;

  const amountResult = useMemo(
    () => calculateAddonByAmount(parsedCost, parsedShares, parsedAddPrice, parsedBudget),
    [parsedCost, parsedShares, parsedAddPrice, parsedBudget]
  );

  const targetResult = useMemo(
    () => calculateAddonByTargetCost(parsedCost, parsedShares, parsedAddPrice, parsedTargetCost),
    [parsedCost, parsedShares, parsedAddPrice, parsedTargetCost]
  );

  const simulatedNewCost =
    addonMode === 'amount'
      ? amountResult.valid
        ? amountResult.newAvgCost
        : null
      : targetResult.valid
      ? targetResult.resultingAvgCost
      : null;

  const t0Result = useMemo(() => {
    const commRate = (parseFloat(commissionBp) || 2.5) / 10000;
    return calculateT0Engine({
      currentPrice,
      atr20,
      supportLevel,
      resistanceLevel,
      tradeShares: parseInt(t0SharesInput, 10) || 100,
      atrMultiplier,
      fees: {
        ...DEFAULT_ASHARE_FEES,
        commissionRate: commRate,
      },
    });
  }, [currentPrice, atr20, supportLevel, resistanceLevel, t0SharesInput, atrMultiplier, commissionBp]);

  // Push chart overlay lines upward whenever cost / T0 values change
  useEffect(() => {
    onOverlayChange({
      showCostLines,
      currentCostPrice: parsedCost > 0 ? parsedCost : null,
      simulatedCostPrice: simulatedNewCost,
      showT0Lines,
      t0BuyPrice: t0Result.forwardT.buyPrice,
      t0SellPrice: t0Result.forwardT.sellPrice,
    });
  }, [
    showCostLines,
    parsedCost,
    simulatedNewCost,
    showT0Lines,
    t0Result.forwardT.buyPrice,
    t0Result.forwardT.sellPrice,
    onOverlayChange,
  ]);

  const handleSaveToLocalPortfolio = () => {
    if (!analysis || parsedCost <= 0 || parsedShares <= 0) return;
    onSavePosition({
      code: analysis.code,
      name: analysis.name,
      costPrice: Number(parsedCost.toFixed(2)),
      shares: parsedShares,
    });
  };

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-800 bg-[#111827] overflow-y-auto">
      {/* Top 7-day High Volatility Risk Alert Banner */}
      {analysis?.has_recent_7d_risk && analysis.recent_7d_risk_events.length > 0 && (
        <div className="border-b border-red-500/40 bg-gradient-to-r from-red-950/90 via-red-900/60 to-amber-950/70 p-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-red-300">
                高波动风险提醒（近 7 日存在敏感事件）
              </div>
              <div className="mt-1 space-y-1">
                {analysis.recent_7d_risk_events.map((ev) => (
                  <div key={ev.id} className="text-[11px] leading-snug text-red-100/90">
                    <span className="mr-1 rounded bg-red-500/30 px-1 py-0.5 text-[10px] font-semibold text-red-200">
                      {ev.sub_type}
                    </span>
                    <span className="text-red-200/80 tabular-nums">[{ev.date}]</span> {ev.title}
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-amber-200/80">
                建议谨慎补仓或调宽做 T0 止损间距，谨防跳空缺口风险。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tool Switcher */}
      <div className="grid grid-cols-2 border-b border-slate-800 bg-[#0d1322] p-1">
        <button
          type="button"
          onClick={() => setToolTab('addon')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
            toolTab === 'addon'
              ? 'bg-slate-800 text-sky-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calculator className="h-3.5 w-3.5" />
          补仓计算器
        </button>
        <button
          type="button"
          onClick={() => setToolTab('t0')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
            toolTab === 't0'
              ? 'bg-slate-800 text-amber-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          做 T0 价格引擎
        </button>
      </div>

      {/* Panel Content */}
      <div className="flex-1 p-3.5 space-y-4">
        {toolTab === 'addon' ? (
          <>
            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b0f19] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setAddonMode('amount')}
                className={`rounded-md py-1 text-[11px] font-medium ${
                  addonMode === 'amount' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                按补仓金额计算
              </button>
              <button
                type="button"
                onClick={() => setAddonMode('target')}
                className={`rounded-md py-1 text-[11px] font-medium ${
                  addonMode === 'target' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                按目标成本反推
              </button>
            </div>

            {/* Position Inputs */}
            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0e1525] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-300">当前持仓参数</span>
                <button
                  type="button"
                  onClick={handleSaveToLocalPortfolio}
                  className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-sky-400 hover:bg-slate-700"
                  title="将当前成本价与股数保存到本地持仓"
                >
                  <Save className="h-3 w-3" />
                  存入持仓
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">原成本价 (元)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={costPriceInput}
                    onChange={(e) => setCostPriceInput(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">原持仓 (股)</label>
                  <input
                    type="number"
                    step="100"
                    value={sharesInput}
                    onChange={(e) => setSharesInput(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Add-on Inputs */}
            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0e1525] p-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] text-slate-400">计划补仓价 (元)</label>
                  {currentPrice > 0 && (
                    <button
                      type="button"
                      onClick={() => setAddPriceInput(currentPrice.toFixed(2))}
                      className="text-[10px] text-sky-400 hover:underline"
                    >
                      填入现价 {currentPrice.toFixed(2)}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={addPriceInput}
                  onChange={(e) => setAddPriceInput(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>

              {addonMode === 'amount' ? (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">补仓预算金额 (元)</label>
                  <input
                    type="number"
                    step="1000"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">期望目标成本价 (元)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={targetCostInput}
                    onChange={(e) => setTargetCostInput(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Chart Overlay Toggle */}
            <button
              type="button"
              onClick={() => setShowCostLines((v) => !v)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition ${
                showCostLines
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : 'border-slate-700 bg-[#0b0f19] text-slate-400'
              }`}
            >
              <span>在 K 线图绘制成本线</span>
              {showCostLines ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>

            {/* Results Card */}
            <div className="rounded-xl border border-slate-700/80 bg-[#161f30] p-3.5 space-y-2.5">
              <div className="text-[11px] font-semibold text-slate-300">
                {addonMode === 'amount' ? '补仓模拟结果（按100股整手）' : '目标成本反推方案'}
              </div>

              {addonMode === 'amount' ? (
                amountResult.valid ? (
                  <div className="space-y-2 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-400">补仓后新成本</span>
                      <span className="text-base font-bold text-sky-400">
                        ¥{amountResult.newAvgCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">拟补股数 / 实际资金</span>
                      <span className="text-slate-100">
                        {amountResult.addShares}股 / ¥{amountResult.actualBudget.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">补仓后总股数</span>
                      <span className="text-slate-100">{amountResult.totalShares} 股</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">成本摊薄幅度</span>
                      <span className="text-emerald-400">-{amountResult.costDropPct.toFixed(2)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">距回本需上涨</span>
                      <span className="text-amber-400">+{Math.max(0, amountResult.breakevenRisePct).toFixed(2)}%</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">请输入有效数值进行测算</div>
                )
              ) : targetResult.valid ? (
                <div className="space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-400">需补仓股数（整手）</span>
                    <span className="text-base font-bold text-sky-400">{targetResult.lotShares} 股</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">所需补仓资金</span>
                    <span className="font-semibold text-amber-300">
                      ¥{targetResult.requiredBudget.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">补仓后实际均价</span>
                    <span className="text-slate-100">¥{targetResult.resultingAvgCost.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">补仓后总持仓</span>
                    <span className="text-slate-100">{targetResult.totalShares} 股</span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-400/90">{targetResult.reason}</div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Technical Basis for T0 */}
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-[#0e1525] p-2.5 text-center tabular-nums">
              <div>
                <div className="text-[10px] text-slate-400">20日 ATR</div>
                <div className="mt-0.5 text-xs font-bold text-cyan-400">{atr20.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">支撑位</div>
                <div className="mt-0.5 text-xs font-bold text-emerald-400">{supportLevel.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">压力位</div>
                <div className="mt-0.5 text-xs font-bold text-red-400">{resistanceLevel.toFixed(2)}</div>
              </div>
            </div>

            {/* T0 Parameters & A-Share Fees */}
            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0e1525] p-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">做 T 股数 (股)</label>
                  <input
                    type="number"
                    step="100"
                    min="100"
                    value={t0SharesInput}
                    onChange={(e) => setT0SharesInput(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">佣金率 (万分之)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={commissionBp}
                    onChange={(e) => setCommissionBp(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span>ATR 波动系数</span>
                  <span className="tabular-nums text-cyan-400">{atrMultiplier.toFixed(2)} × ATR</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="1.0"
                  step="0.05"
                  value={atrMultiplier}
                  onChange={(e) => setAtrMultiplier(parseFloat(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div className="text-[10px] text-slate-500">
                A 股税费：佣金最低¥5 + 卖出印花税 0.05% + 双向过户费 0.001%
              </div>
            </div>

            {/* Toggle T0 Lines on K-line */}
            <button
              type="button"
              onClick={() => setShowT0Lines((v) => !v)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition ${
                showT0Lines
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-slate-700 bg-[#0b0f19] text-slate-400'
              }`}
            >
              <span>在 K 线图绘制 T0 参考买卖线</span>
              {showT0Lines ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>

            {/* Break-even Spread */}
            <div className="rounded-xl border border-slate-700/80 bg-[#161f30] p-3 tabular-nums">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">单次双边总费用</span>
                <span className="font-semibold text-slate-100">¥{t0Result.totalFee.toFixed(2)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="text-slate-400">保本价差</span>
                <span className="font-bold text-amber-400">
                  ¥{t0Result.breakevenSpread.toFixed(3)} ({t0Result.breakevenSpreadPct.toFixed(2)}%)
                </span>
              </div>
            </div>

            {/* Forward T & Reverse T Reference Plans */}
            <div className="space-y-2.5">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300">正 T 方案（先买后卖）</span>
                  <span className="text-[11px] font-semibold text-emerald-400">
                    净赚 ¥{t0Result.forwardT.netProfit.toFixed(1)} (+{t0Result.forwardT.netProfitPct.toFixed(2)}%)
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-[#0b0f19]/80 p-2">
                    <div className="text-[10px] text-slate-400">参考低吸买价</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-400">
                      ¥{t0Result.forwardT.buyPrice.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded bg-[#0b0f19]/80 p-2">
                    <div className="text-[10px] text-slate-400">参考高抛卖价</div>
                    <div className="mt-0.5 text-sm font-bold text-red-400">
                      ¥{t0Result.forwardT.sellPrice.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-red-300">倒 T 方案（先卖后买）</span>
                  <span className="text-[11px] font-semibold text-red-400">
                    净赚 ¥{t0Result.reverseT.netProfit.toFixed(1)} (+{t0Result.reverseT.netProfitPct.toFixed(2)}%)
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-[#0b0f19]/80 p-2">
                    <div className="text-[10px] text-slate-400">参考冲高卖价</div>
                    <div className="mt-0.5 text-sm font-bold text-red-400">
                      ¥{t0Result.reverseT.sellPrice.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded bg-[#0b0f19]/80 p-2">
                    <div className="text-[10px] text-slate-400">参考回落接回价</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-400">
                      ¥{t0Result.reverseT.buybackPrice.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
