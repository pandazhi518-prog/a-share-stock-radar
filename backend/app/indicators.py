from __future__ import annotations

from typing import Optional
from .models import KlineBar, TechnicalSummary


def _round(val: Optional[float], digits: int = 3) -> Optional[float]:
    if val is None:
        return None
    return round(val, digits)


def _compute_sma(values: list[float], period: int) -> list[Optional[float]]:
    result: list[Optional[float]] = [None] * len(values)
    if len(values) < period:
        return result
    running_sum = sum(values[:period])
    result[period - 1] = running_sum / period
    for i in range(period, len(values)):
        running_sum += values[i] - values[i - period]
        result[i] = running_sum / period
    return result


def _compute_ema(values: list[float], period: int) -> list[float]:
    if not values:
        return []
    k = 2.0 / (period + 1)
    ema = [values[0]]
    for price in values[1:]:
        ema.append(price * k + ema[-1] * (1.0 - k))
    return ema


def _compute_macd(
    closes: list[float], fast: int = 12, slow: int = 26, signal_period: int = 9
) -> tuple[list[Optional[float]], list[Optional[float]], list[Optional[float]]]:
    n = len(closes)
    if n == 0:
        return [], [], []
    ema_fast = _compute_ema(closes, fast)
    ema_slow = _compute_ema(closes, slow)
    dif_raw = [f - s for f, s in zip(ema_fast, ema_slow)]
    dea_raw = _compute_ema(dif_raw, signal_period)
    hist_raw = [(d - e) * 2.0 for d, e in zip(dif_raw, dea_raw)]

    dif: list[Optional[float]] = [None if i < slow - 1 else dif_raw[i] for i in range(n)]
    dea: list[Optional[float]] = [None if i < slow - 1 else dea_raw[i] for i in range(n)]
    hist: list[Optional[float]] = [None if i < slow - 1 else hist_raw[i] for i in range(n)]
    return dif, dea, hist


def _compute_rsi(closes: list[float], period: int = 14) -> list[Optional[float]]:
    n = len(closes)
    result: list[Optional[float]] = [None] * n
    if n <= period:
        return result

    gains: list[float] = []
    losses: list[float] = []
    for i in range(1, period + 1):
        delta = closes[i] - closes[i - 1]
        gains.append(max(delta, 0.0))
        losses.append(max(-delta, 0.0))

    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period

    def _rsi_val(g: float, l: float) -> float:
        if l == 0:
            return 100.0 if g > 0 else 50.0
        rs = g / l
        return 100.0 - (100.0 / (1.0 + rs))

    result[period] = _rsi_val(avg_gain, avg_loss)
    for i in range(period + 1, n):
        delta = closes[i] - closes[i - 1]
        gain = max(delta, 0.0)
        loss = max(-delta, 0.0)
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        result[i] = _rsi_val(avg_gain, avg_loss)
    return result


def _compute_atr(bars: list[dict], period: int = 20) -> list[Optional[float]]:
    n = len(bars)
    result: list[Optional[float]] = [None] * n
    if n < period:
        return result

    true_ranges: list[float] = []
    for i, bar in enumerate(bars):
        high = bar["high"]
        low = bar["low"]
        if i == 0:
            tr = high - low
        else:
            prev_close = bars[i - 1]["close"]
            tr = max(high - low, abs(high - prev_close), abs(low - prev_close))
        true_ranges.append(tr)

    atr = sum(true_ranges[:period]) / period
    result[period - 1] = atr
    for i in range(period, n):
        atr = (atr * (period - 1) + true_ranges[i]) / period
        result[i] = atr
    return result


def calculate_indicators(raw_bars: list[dict]) -> tuple[list[KlineBar], TechnicalSummary]:
    """Compute MA5/20/60, MACD, RSI14, ATR20, signals and support/resistance purely in memory."""
    if not raw_bars:
        empty_summary = TechnicalSummary(
            support_level=0.0,
            resistance_level=0.0,
            pivot_price=0.0,
            recent_20d_low=0.0,
            recent_20d_high=0.0,
        )
        return [], empty_summary

    bars = sorted(raw_bars, key=lambda b: b["time"])
    closes = [float(b["close"]) for b in bars]

    ma5 = _compute_sma(closes, 5)
    ma20 = _compute_sma(closes, 20)
    ma60 = _compute_sma(closes, 60)
    dif, dea, hist = _compute_macd(closes, 12, 26, 9)
    rsi14 = _compute_rsi(closes, 14)
    atr20 = _compute_atr(bars, 20)

    kline_bars: list[KlineBar] = []
    for i, b in enumerate(bars):
        signal = None
        if (
            i > 0
            and ma5[i] is not None
            and ma20[i] is not None
            and ma5[i - 1] is not None
            and ma20[i - 1] is not None
        ):
            prev_diff = ma5[i - 1] - ma20[i - 1]
            curr_diff = ma5[i] - ma20[i]
            if prev_diff <= 0 < curr_diff and (hist[i] is None or hist[i] >= 0):
                signal = "buy"
            elif prev_diff >= 0 > curr_diff and (hist[i] is None or hist[i] <= 0):
                signal = "sell"

        kline_bars.append(
            KlineBar(
                time=b["time"],
                open=round(float(b["open"]), 2),
                high=round(float(b["high"]), 2),
                low=round(float(b["low"]), 2),
                close=round(float(b["close"]), 2),
                volume=round(float(b.get("volume", 0.0)), 2),
                amount=round(float(b["amount"]), 2) if b.get("amount") is not None else None,
                ma5=_round(ma5[i], 2),
                ma20=_round(ma20[i], 2),
                ma60=_round(ma60[i], 2),
                macd_dif=_round(dif[i], 3),
                macd_dea=_round(dea[i], 3),
                macd_hist=_round(hist[i], 3),
                rsi14=_round(rsi14[i], 2),
                atr20=_round(atr20[i], 3),
                signal=signal,
            )
        )

    recent_20 = kline_bars[-20:]
    recent_20d_low = min(b.low for b in recent_20)
    recent_20d_high = max(b.high for b in recent_20)
    last_bar = kline_bars[-1]
    pivot = (last_bar.high + last_bar.low + last_bar.close) / 3.0
    # Blend classical pivot S1/R1 with recent 20-day swing levels for realistic A-share T0 bounds
    s1 = 2.0 * pivot - last_bar.high
    r1 = 2.0 * pivot - last_bar.low
    support_level = round(max(recent_20d_low, min(s1, last_bar.close * 0.985)), 2)
    resistance_level = round(min(recent_20d_high, max(r1, last_bar.close * 1.015)), 2)
    if support_level >= last_bar.close:
        support_level = round(last_bar.close - (last_bar.atr20 or last_bar.close * 0.015) * 0.6, 2)
    if resistance_level <= last_bar.close:
        resistance_level = round(last_bar.close + (last_bar.atr20 or last_bar.close * 0.015) * 0.6, 2)

    summary = TechnicalSummary(
        latest_ma5=last_bar.ma5,
        latest_ma20=last_bar.ma20,
        latest_ma60=last_bar.ma60,
        latest_rsi14=last_bar.rsi14,
        latest_atr20=last_bar.atr20,
        latest_macd_dif=last_bar.macd_dif,
        latest_macd_dea=last_bar.macd_dea,
        latest_macd_hist=last_bar.macd_hist,
        support_level=support_level,
        resistance_level=resistance_level,
        pivot_price=round(pivot, 2),
        recent_20d_low=round(recent_20d_low, 2),
        recent_20d_high=round(recent_20d_high, 2),
    )
    return kline_bars, summary
