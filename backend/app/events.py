from __future__ import annotations

import hashlib
from datetime import date, datetime
from typing import Iterable

from .models import EventCategory, SentimentTag, StockEvent


CATEGORY_LABELS: dict[EventCategory, str] = {
    "insider_buyback": "增减持/回购",
    "shareholder_meeting": "股东大会",
    "dividend": "分红除权",
    "lockup_unlock": "限售解禁",
    "earnings": "业绩/财报",
}


def classify_event(
    code: str,
    stock_name: str,
    event_date: str,
    title: str,
    summary: str = "",
    hint_category: EventCategory | None = None,
    source: str = "同花顺公告",
) -> StockEvent:
    """Classify an announcement/event into category, badge, sentiment tag, and volatility flag."""
    text = f"{title} {summary}"
    category: EventCategory
    sub_type: str
    badge: str
    sentiment: SentimentTag
    is_high_vol = False

    if hint_category == "lockup_unlock" or any(k in text for k in ("解禁", "限售股上市", "限售股份")):
        category = "lockup_unlock"
        sub_type = "限售解禁"
        badge = "解"
        sentiment = "风险"
        is_high_vol = True
    elif hint_category == "dividend" or any(k in text for k in ("分红", "派息", "除权", "除息", "利润分配", "送转")):
        category = "dividend"
        sub_type = "分红除权"
        badge = "息"
        sentiment = "利好"
    elif hint_category == "shareholder_meeting" or any(k in text for k in ("股东大会", "股东会")):
        category = "shareholder_meeting"
        sub_type = "股东大会"
        badge = "会"
        sentiment = "中性"
    elif hint_category == "insider_buyback" or any(k in text for k in ("减持", "增持", "回购")):
        category = "insider_buyback"
        if "减持" in text:
            sub_type = "减持"
            badge = "减"
            sentiment = "风险"
            is_high_vol = True
        elif "回购" in text:
            sub_type = "回购"
            badge = "购"
            sentiment = "利好"
        else:
            sub_type = "增持"
            badge = "增"
            sentiment = "利好"
    else:
        category = "earnings"
        sub_type = "业绩预告" if any(k in text for k in ("预告", "快报")) else "财报披露"
        badge = "绩"
        is_high_vol = True
        if any(k in text for k in ("预增", "扭亏", "增长", "超预期", "大增", "新高")):
            sentiment = "利好"
        elif any(k in text for k in ("预减", "首亏", "续亏", "下滑", "下降", "亏损", "下修")):
            sentiment = "风险"
        else:
            sentiment = "中性"

    raw_id = f"{code}|{event_date}|{category}|{title}"
    event_id = hashlib.md5(raw_id.encode("utf-8")).hexdigest()[:12]

    return StockEvent(
        id=event_id,
        code=code,
        stock_name=stock_name,
        date=event_date,
        title=title,
        summary=summary or title,
        category=category,
        category_label=CATEGORY_LABELS[category],
        sub_type=sub_type,
        chart_badge=badge,
        sentiment=sentiment,
        is_high_volatility=is_high_vol,
        source=source,
    )


def sort_and_dedup_events(events: Iterable[StockEvent]) -> list[StockEvent]:
    seen: set[str] = set()
    unique: list[StockEvent] = []
    for ev in events:
        if ev.id not in seen:
            seen.add(ev.id)
            unique.append(ev)
    unique.sort(key=lambda e: (e.date, e.id), reverse=True)
    return unique


def detect_recent_7d_risk_events(
    events: list[StockEvent], reference_date: date | None = None
) -> list[StockEvent]:
    """Return high-volatility events (减持 / 限售解禁 / 业绩预告或财报) within ±7 days."""
    today = reference_date or date.today()
    flagged: list[StockEvent] = []
    for ev in events:
        if not ev.is_high_volatility:
            continue
        try:
            ev_dt = datetime.strptime(ev.date[:10], "%Y-%m-%d").date()
        except ValueError:
            continue
        if abs((ev_dt - today).days) <= 7:
            flagged.append(ev)
    return flagged
