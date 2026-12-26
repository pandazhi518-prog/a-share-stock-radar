from __future__ import annotations

import hashlib
import math
import random
from datetime import date, datetime, timedelta

from .events import classify_event, sort_and_dedup_events
from .models import StockEvent, StockSearchItem, StockSnapshot

DEMO_UNIVERSE: dict[str, tuple[str, float, float]] = {
    "600519.SH": ("贵州茅台", 1568.0, 0.017),
    "300750.SZ": ("宁德时代", 248.5, 0.026),
    "000001.SZ": ("平安银行", 11.82, 0.018),
    "601318.SH": ("中国平安", 54.60, 0.021),
    "002594.SZ": ("比亚迪", 296.40, 0.024),
    "600036.SH": ("招商银行", 39.25, 0.016),
    "688981.SH": ("中芯国际", 92.80, 0.032),
    "000858.SZ": ("五粮液", 142.30, 0.020),
    "600900.SH": ("长江电力", 29.85, 0.011),
    "300059.SZ": ("东方财富", 24.60, 0.031),
}


def normalize_thscode(raw_code: str) -> str:
    code = raw_code.strip().upper()
    if "." in code:
        return code
    digits = "".join(ch for ch in code if ch.isdigit())
    if len(digits) != 6:
        return code
    if digits.startswith(("6", "9")):
        return f"{digits}.SH"
    if digits.startswith(("4", "8")):
        return f"{digits}.BJ"
    return f"{digits}.SZ"


def _seed_for(code: str) -> int:
    return int(hashlib.sha256(code.encode("utf-8")).hexdigest()[:8], 16)


def _stock_meta(code: str) -> tuple[str, float, float]:
    norm = normalize_thscode(code)
    if norm in DEMO_UNIVERSE:
        return DEMO_UNIVERSE[norm]
    rng = random.Random(_seed_for(norm))
    base_price = round(rng.uniform(12.0, 120.0), 2)
    vol = round(rng.uniform(0.016, 0.03), 3)
    return (f"A股样本 {norm[:6]}", base_price, vol)


def search_demo_stocks(query: str, limit: int = 10) -> list[StockSearchItem]:
    q = query.strip().upper()
    results: list[StockSearchItem] = []
    for code, (name, _, _) in DEMO_UNIVERSE.items():
        if not q or q in code or q in name.upper():
            results.append(StockSearchItem(code=code, name=name, market=code.split(".")[-1]))
    if not results and q.isdigit() and len(q) == 6:
        norm = normalize_thscode(q)
        results.append(StockSearchItem(code=norm, name=f"A股 {q}", market=norm.split(".")[-1]))
    return results[:limit]


def _trading_dates_5y(end_date: date) -> list[date]:
    start_date = end_date - timedelta(days=365 * 5)
    days: list[date] = []
    cur = start_date
    while cur <= end_date:
        if cur.weekday() < 5:
            days.append(cur)
        cur += timedelta(days=1)
    return days


def generate_demo_klines(code: str, end_date: date | None = None) -> tuple[str, list[dict]]:
    norm = normalize_thscode(code)
    name, anchor_price, daily_vol = _stock_meta(norm)
    today = end_date or date.today()
    trading_days = _trading_dates_5y(today)

    rng = random.Random(_seed_for(norm))
    n = len(trading_days)
    # Build deterministic mean-reverting + cyclical price series ending near anchor_price
    log_returns = [rng.gauss(0.0002, daily_vol) for _ in range(n)]
    path = [1.0]
    for i, r in enumerate(log_returns):
        cycle = 0.0012 * math.sin(i / 45.0)
        path.append(max(0.25, path[-1] * math.exp(r + cycle)))
    scale = anchor_price / path[-1]

    bars: list[dict] = []
    prev_close = round(path[0] * scale, 2)
    for i, dt in enumerate(trading_days):
        close = round(max(1.0, path[i + 1] * scale), 2)
        gap = rng.gauss(0.0, daily_vol * 0.25)
        open_p = round(max(1.0, prev_close * (1.0 + gap)), 2)
        spread = abs(rng.gauss(0.0, daily_vol * 0.75))
        high = round(max(open_p, close) * (1.0 + spread), 2)
        low = round(max(0.5, min(open_p, close) * (1.0 - spread * 0.9)), 2)
        vol = round(rng.uniform(45_000, 320_000) * (1.0 + abs(close - open_p) / max(open_p, 1.0) * 18.0), 0)
        amt = round(vol * close, 2)
        bars.append(
            {
                "time": dt.isoformat(),
                "open": open_p,
                "high": high,
                "low": low,
                "close": close,
                "volume": vol,
                "amount": amt,
            }
        )
        prev_close = close

    return name, bars


def generate_demo_snapshot(code: str, bars: list[dict] | None = None) -> StockSnapshot:
    norm = normalize_thscode(code)
    name, raw_bars = (
        (_stock_meta(norm)[0], bars) if bars else generate_demo_klines(norm)
    )
    last = raw_bars[-1]
    prev = raw_bars[-2] if len(raw_bars) >= 2 else last
    prev_close = float(prev["close"])
    price = float(last["close"])
    change = round(price - prev_close, 2)
    change_pct = round((change / prev_close) * 100.0, 2) if prev_close else 0.0
    rng = random.Random(_seed_for(norm) + 99)
    return StockSnapshot(
        code=norm,
        name=name,
        price=price,
        prev_close=prev_close,
        open=float(last["open"]),
        high=float(last["high"]),
        low=float(last["low"]),
        change=change,
        change_pct=change_pct,
        volume=float(last["volume"]),
        amount=float(last["amount"]),
        turnover_rate=round(rng.uniform(0.65, 4.85), 2),
        timestamp=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    )


def generate_demo_events(code: str, bars: list[dict] | None = None) -> list[StockEvent]:
    norm = normalize_thscode(code)
    name, raw_bars = (
        (_stock_meta(norm)[0], bars) if bars else generate_demo_klines(norm)
    )
    if not raw_bars:
        return []

    dates = [b["time"] for b in raw_bars]
    today = date.today()
    rng = random.Random(_seed_for(norm) + 2026)

    def pick_date(offset_from_end: int) -> str:
        idx = max(0, min(len(dates) - 1, len(dates) - 1 - offset_from_end))
        return dates[idx]

    events: list[StockEvent] = []

    # Recent 7-day events (some stocks have high-volatility risk events to showcase the calculator alert!)
    code_hash = _seed_for(norm) % 3
    if code_hash == 0:
        events.append(
            classify_event(
                norm,
                name,
                (today - timedelta(days=2)).isoformat(),
                f"{name}股东集中竞价减持计划预披露公告",
                "持股5%以上股东拟在未来3个月内减持不超过公司总股本1.2%的股份，短期存在筹码承压风险。",
                hint_category="insider_buyback",
                source="同花顺公告(模拟)",
            )
        )
    elif code_hash == 1:
        events.append(
            classify_event(
                norm,
                name,
                (today + timedelta(days=3)).isoformat(),
                f"{name}关于首次公开发行前部分限售股上市流通解禁的提示性公告",
                "本次解除限售股份数量占公司总股本的4.85%，上市流通日临近，请注意短期波动风险。",
                hint_category="lockup_unlock",
                source="同花顺公告(模拟)",
            )
        )
    else:
        events.append(
            classify_event(
                norm,
                name,
                (today - timedelta(days=1)).isoformat(),
                f"{name}年度业绩预告：预计归母净利润同比预增18%-25%",
                "主营业务订单交付提速与毛利率改善带动盈利增长，财报披露窗口期波动加大。",
                hint_category="earnings",
                source="同花顺公告(模拟)",
            )
        )

    # Historical events mapped onto K-line trading dates over the past 5 years
    historical_templates = [
        (12, "shareholder_meeting", f"{name}临时股东大会决议公告", "审议通过年度资本开支及股权激励调整议案，现场与网络投票表决通过率98.4%。"),
        (35, "insider_buyback", f"{name}关于以集中竞价交易方式回购公司股份的进展公告", "截至本月末累计回购金额达4.2亿元，回购股份将用于员工持股计划或注销。"),
        (78, "earnings", f"{name}第三季度报告正式披露", "前三季度营业收入同比增长12.6%，经营性现金流净额保持稳健。"),
        (125, "dividend", f"{name}年度权益分派实施公告（每10股派发现金红利）", "股权登记日与除权除息日确定，现金分红比例维持行业领先水平。"),
        (170, "insider_buyback", f"{name}控股股东增持公司股份计划实施完成公告", "控股股东通过集中竞价累计增持公司股份0.65%，彰显长期发展信心。"),
        (230, "earnings", f"{name}半年度业绩快报披露", "核心产品出货量稳步增长，研发投入占比维持在6.5%以上。"),
        (295, "shareholder_meeting", f"{name}年度股东大会通知", "审议年度董事会工作报告、利润分配预案及续聘审计机构议案。"),
        (360, "dividend", f"{name}中期分红除权除息实施公告", "响应分红新政，实施中期现金分红，提升投资者回报。"),
        (430, "lockup_unlock", f"{name}股权激励归属限售股解禁上市公告", "本批次激励对象归属股份解除限售，占总股本比例约0.92%。"),
        (510, "insider_buyback", f"{name}部分高管减持计划实施完毕公告", "因个人资金需求，相关高管累计减持股份占总股本0.18%。"),
        (640, "earnings", f"{name}年度报告及利润分配预案公告", "全年扣非归母净利润实现双位数增长，拟向全体股东派发现金红利。"),
        (820, "dividend", f"{name}历史年度分红除权除息公告", "年度利润分配方案实施完毕，除权除息后股价平稳运行。"),
        (980, "insider_buyback", f"{name}管理层增持公司股份公告", "公司核心管理团队以自有资金增持股份，锁定期12个月。"),
    ]

    for offset, cat, title, summary in historical_templates:
        jitter = rng.randint(-4, 4)
        ev_date = pick_date(max(5, offset + jitter))
        events.append(
            classify_event(
                norm,
                name,
                ev_date,
                title,
                summary,
                hint_category=cat,  # type: ignore[arg-type]
                source="同花顺公告(模拟)",
            )
        )

    return sort_and_dedup_events(events)
