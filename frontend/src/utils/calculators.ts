export interface AddonByAmountResult {
  valid: boolean;
  addShares: number;
  actualBudget: number;
  totalShares: number;
  totalCost: number;
  newAvgCost: number;
  costDropPct: number;
  breakevenRisePct: number;
}

export interface AddonByTargetResult {
  valid: boolean;
  reason?: string;
  exactShares: number;
  lotShares: number; // Rounded up to 100-share A-share lots (手)
  requiredBudget: number;
  totalShares: number;
  resultingAvgCost: number;
}

export interface AShareFeeConfig {
  commissionRate: number; // e.g. 0.00025 (万2.5)
  minCommission: number;  // e.g. 5 RMB
  stampDutyRate: number;  // 0.0005 (千0.5, sell side only)
  transferFeeRate: number; // 0.00001 (十万分之一, both sides)
}

export const DEFAULT_ASHARE_FEES: AShareFeeConfig = {
  commissionRate: 0.00025,
  minCommission: 5,
  stampDutyRate: 0.0005,
  transferFeeRate: 0.00001,
};

export interface T0EngineResult {
  tradeShares: number;
  buyFee: number;
  sellFee: number;
  totalFee: number;
  breakevenSpread: number;    // RMB per share
  breakevenSpreadPct: number; // %
  forwardT: {
    buyPrice: number;
    sellPrice: number;
    grossProfit: number;
    netProfit: number;
    netProfitPct: number;
  };
  reverseT: {
    sellPrice: number;
    buybackPrice: number;
    grossProfit: number;
    netProfit: number;
    netProfitPct: number;
  };
}

/**
 * Mode A: Calculate new average cost given add-on budget (rounded to 100-share A-share lots).
 */
export function calculateAddonByAmount(
  currentCost: number,
  currentShares: number,
  addPrice: number,
  addBudget: number
): AddonByAmountResult {
  if (currentCost <= 0 || currentShares < 0 || addPrice <= 0 || addBudget <= 0) {
    return {
      valid: false,
      addShares: 0,
      actualBudget: 0,
      totalShares: currentShares,
      totalCost: currentCost * currentShares,
      newAvgCost: currentCost,
      costDropPct: 0,
      breakevenRisePct: 0,
    };
  }
  const lots = Math.floor(addBudget / (addPrice * 100));
  const addShares = Math.max(lots * 100, 100);
  const actualBudget = addShares * addPrice;
  const totalShares = currentShares + addShares;
  const totalCost = currentCost * currentShares + actualBudget;
  const newAvgCost = totalCost / totalShares;
  const costDropPct = currentCost > 0 ? ((currentCost - newAvgCost) / currentCost) * 100 : 0;
  const breakevenRisePct = ((newAvgCost - addPrice) / addPrice) * 100;

  return {
    valid: true,
    addShares,
    actualBudget,
    totalShares,
    totalCost,
    newAvgCost,
    costDropPct,
    breakevenRisePct,
  };
}

/**
 * Mode B: Reverse-calculate required shares & capital to reach a target average cost.
 * Formula: (C0 * Q0 + P_add * Q_add) / (Q0 + Q_add) = C_target
 * => Q_add = Q0 * (C0 - C_target) / (C_target - P_add)
 */
export function calculateAddonByTargetCost(
  currentCost: number,
  currentShares: number,
  addPrice: number,
  targetCost: number
): AddonByTargetResult {
  if (currentCost <= 0 || currentShares <= 0 || addPrice <= 0 || targetCost <= 0) {
    return {
      valid: false,
      reason: '请输入有效的持仓成本、股数、补仓价与目标成本',
      exactShares: 0,
      lotShares: 0,
      requiredBudget: 0,
      totalShares: currentShares,
      resultingAvgCost: currentCost,
    };
  }
  if (addPrice >= currentCost) {
    return {
      valid: false,
      reason: '补仓价需低于当前持仓成本才能摊薄成本',
      exactShares: 0,
      lotShares: 0,
      requiredBudget: 0,
      totalShares: currentShares,
      resultingAvgCost: currentCost,
    };
  }
  if (targetCost <= addPrice || targetCost >= currentCost) {
    return {
      valid: false,
      reason: `目标成本必须介于补仓价 (${addPrice.toFixed(2)}) 与原成本 (${currentCost.toFixed(2)}) 之间`,
      exactShares: 0,
      lotShares: 0,
      requiredBudget: 0,
      totalShares: currentShares,
      resultingAvgCost: currentCost,
    };
  }

  const exactShares = (currentShares * (currentCost - targetCost)) / (targetCost - addPrice);
  const lotShares = Math.ceil(exactShares / 100) * 100;
  const requiredBudget = lotShares * addPrice;
  const totalShares = currentShares + lotShares;
  const resultingAvgCost = (currentCost * currentShares + requiredBudget) / totalShares;

  return {
    valid: true,
    exactShares,
    lotShares,
    requiredBudget,
    totalShares,
    resultingAvgCost,
  };
}

function calcTradeFees(buyAmount: number, sellAmount: number, fees: AShareFeeConfig) {
  const buyCommission = Math.max(fees.minCommission, buyAmount * fees.commissionRate);
  const sellCommission = Math.max(fees.minCommission, sellAmount * fees.commissionRate);
  const stampDuty = sellAmount * fees.stampDutyRate;
  const transferFee = (buyAmount + sellAmount) * fees.transferFeeRate;
  return {
    buyFee: buyCommission + buyAmount * fees.transferFeeRate,
    sellFee: sellCommission + stampDuty + sellAmount * fees.transferFeeRate,
    totalFee: buyCommission + sellCommission + stampDuty + transferFee,
  };
}

/**
 * Intraday T+0 Price Engine combining 20-day ATR, support/resistance levels, and A-share fees.
 */
export function calculateT0Engine(params: {
  currentPrice: number;
  atr20: number;
  supportLevel: number;
  resistanceLevel: number;
  tradeShares: number;
  atrMultiplier?: number;
  fees?: AShareFeeConfig;
}): T0EngineResult {
  const {
    currentPrice,
    atr20,
    supportLevel,
    resistanceLevel,
    tradeShares,
    atrMultiplier = 0.55,
    fees = DEFAULT_ASHARE_FEES,
  } = params;

  const shares = Math.max(100, Math.floor(tradeShares / 100) * 100);
  const effectiveAtr = atr20 > 0 ? atr20 : currentPrice * 0.02;

  // Compute breakeven round-trip fees at current price
  const baseValue = currentPrice * shares;
  const baseFees = calcTradeFees(baseValue, baseValue, fees);
  const breakevenSpread = baseFees.totalFee / shares;
  const breakevenSpreadPct = currentPrice > 0 ? (breakevenSpread / currentPrice) * 100 : 0;

  // Blend ATR band with technical support/resistance
  const atrBuy = currentPrice - effectiveAtr * atrMultiplier;
  const atrSell = currentPrice + effectiveAtr * atrMultiplier;

  const forwardBuy = Number(Math.max(0.01, (atrBuy + supportLevel) / 2).toFixed(2));
  const forwardSell = Number(Math.max(forwardBuy + breakevenSpread * 1.5, (atrSell + resistanceLevel) / 2).toFixed(2));

  const fwdFees = calcTradeFees(forwardBuy * shares, forwardSell * shares, fees);
  const fwdGross = (forwardSell - forwardBuy) * shares;
  const fwdNet = fwdGross - fwdFees.totalFee;
  const fwdNetPct = forwardBuy > 0 ? (fwdNet / (forwardBuy * shares)) * 100 : 0;

  const revSell = Number(Math.max(currentPrice + breakevenSpread, (atrSell * 0.6 + resistanceLevel * 0.4)).toFixed(2));
  const revBuyback = Number(Math.max(0.01, Math.min(revSell - breakevenSpread * 1.5, atrBuy * 0.6 + supportLevel * 0.4)).toFixed(2));

  const revFees = calcTradeFees(revBuyback * shares, revSell * shares, fees);
  const revGross = (revSell - revBuyback) * shares;
  const revNet = revGross - revFees.totalFee;
  const revNetPct = revSell > 0 ? (revNet / (revSell * shares)) * 100 : 0;

  return {
    tradeShares: shares,
    buyFee: baseFees.buyFee,
    sellFee: baseFees.sellFee,
    totalFee: baseFees.totalFee,
    breakevenSpread,
    breakevenSpreadPct,
    forwardT: {
      buyPrice: forwardBuy,
      sellPrice: forwardSell,
      grossProfit: fwdGross,
      netProfit: fwdNet,
      netProfitPct: fwdNetPct,
    },
    reverseT: {
      sellPrice: revSell,
      buybackPrice: revBuyback,
      grossProfit: revGross,
      netProfit: revNet,
      netProfitPct: revNetPct,
    },
  };
}
