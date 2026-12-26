from __future__ import annotations

import asyncio
import json
import os
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx

from .demo_data import (
    generate_demo_events,
    generate_demo_klines,
    generate_demo_snapshot,
    normalize_thscode,
    search_demo_stocks,
)
from .events import classify_event, detect_recent_7d_risk_events, sort_and_dedup_events
from .indicators import calculate_indicators
from .models import (
    BatchEventsResponse,
    BatchSnapshotsResponse,
    DataSourceType,
    StockAnalysisResponse,
    StockEvent,
    StockSearchItem,
    StockSnapshot,
)

EASTMONEY_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Referer": "https://quote.eastmoney.com/",
    "Accept": "application/json, text/plain, */*",
}

EVENT_KEYWORDS = (
    "增持", "减持", "回购", "股东大会", "股东会",
    "分红", "派息", "除权", "除息", "利润分配", "送转",
    "解禁", "限售", "业绩预告", "业绩快报", "年度报告", "半年度报告", "季度报告", "年报", "季报",
)


def _to_eastmoney_secid(thscode: str) -> str:
    norm = normalize_thscode(thscode)
    digits, _, market = norm.partition(".")
    prefix = "1" if market == "SH" else "0"
    return f"{prefix}.{digits}"


def _to_tx_symbol(thscode: str) -> str:
    norm = normalize_thscode(thscode)
    digits, _, market = norm.partition(".")
    prefix = market.lower() if market else ("sh" if digits.startswith(("6", "9")) else "bj" if digits.startswith(("4", "8")) else "sz")
    return f"{prefix}{digits}"


def _scale_em_price(val: Any) -> float:
    if val is None or val == "-" or val == "":
        return 0.0
    return round(float(val) / 100.0, 2)


class HithinkAPIError(RuntimeError):
    """Raised when live API fails and strict live mode is enabled."""


class HithinkFinanceClient:
    """Pure stateless async client: Keyless Live Market Data (Eastmoney + Tencent fallback) -> Demo fallback."""

    def __init__(self, http_client: httpx.AsyncClient) -> None:
        self.http = http_client
        self.base_url = os.getenv("HITHINK_FINANCE_BASE_URL", "https://fuyao.aicubes.cn").rstrip("/")
        self.require_live = os.getenv("REQUIRE_LIVE_API", "false").lower() == "true"

    @property
    def api_key(self) -> str:
        return os.getenv("HITHINK_FINANCE_API_KEY", "").strip()

    @property
    def has_api_key(self) -> bool:
        return bool(self.api_key)

    # ------------------------------------------------------------------
    # Keyless Live Market Data: Eastmoney Announcements + Search & Tencent/Eastmoney Quotes/Klines
    # ------------------------------------------------------------------
    async def _em_search(self, query: str, limit: int = 10) -> list[StockSearchItem]:
        if not query.strip():
            return search_demo_stocks("", limit=limit)
        resp = await self.http.get(
            "https://searchapi.eastmoney.com/api/suggest/get",
            params={
                "input": query.strip(),
                "type": "14",
                "token": "D43BF722C8E33BDC906FB84D85E326E8",
                "count": str(limit * 2),
            },
            headers=EASTMONEY_HEADERS,
            timeout=8.0,
        )
        resp.raise_for_status()
        rows = resp.json().get("QuotationCodeTable", {}).get("Data") or []
        items: list[StockSearchItem] = []
        for row in rows:
            mkt = str(row.get("MktNum", ""))
            code6 = str(row.get("Code", ""))
            sec_type = str(row.get("SecurityTypeName", ""))
            if len(code6) != 6 or not code6.isdigit():
                continue
            if "A" not in sec_type and mkt not in ("0", "1"):
                continue
            norm = normalize_thscode(code6)
            items.append(
                StockSearchItem(
                    code=norm,
                    name=str(row.get("Name") or norm),
                    market=norm.split(".")[-1],
                )
            )
            if len(items) >= limit:
                break
        return items

    async def _tx_fetch_snapshots(self, codes: list[str]) -> list[StockSnapshot]:
        if not codes:
            return []
        tx_syms = [_to_tx_symbol(c) for c in codes]
        resp = await self.http.get(
            f"https://qt.gtimg.cn/q={','.join(tx_syms)}",
            timeout=8.0,
        )
        resp.raise_for_status()
        text = resp.content.decode("gbk", errors="ignore")
        snaps: list[StockSnapshot] = []
        for line in text.strip().splitlines():
            if '="' not in line:
                continue
            inner = line.split('="', 1)[1].rsplit('"', 1)[0]
            f = inner.split("~")
            if len(f) < 39 or not f[2]:
                continue
            norm = normalize_thscode(f[2])
            price = float(f[3] or 0)
            prev_close = float(f[4] or price)
            open_p = float(f[5] or prev_close)
            vol_hands = float(f[6] or 0)
            change = float(f[31] or (price - prev_close))
            change_pct = float(f[32] or ((price - prev_close) / prev_close * 100.0 if prev_close else 0.0))
            high = float(f[33] or price)
            low = float(f[34] or price)
            amount_wan = float(f[37] or 0)
            turnover_rate = float(f[38]) if f[38] else None
            ts_raw = f[30]
            ts = (
                f"{ts_raw[0:4]}-{ts_raw[4:6]}-{ts_raw[6:8]} {ts_raw[8:10]}:{ts_raw[10:12]}:{ts_raw[12:14]}"
                if len(ts_raw) >= 14
                else datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            snaps.append(
                StockSnapshot(
                    code=norm,
                    name=f[1] or norm,
                    price=round(price or prev_close, 2),
                    prev_close=round(prev_close, 2),
                    open=round(open_p, 2),
                    high=round(high, 2),
                    low=round(low, 2),
                    change=round(change, 2),
                    change_pct=round(change_pct, 2),
                    volume=vol_hands * 100.0,
                    amount=amount_wan * 10000.0,
                    turnover_rate=round(turnover_rate, 2) if turnover_rate is not None else None,
                    timestamp=ts,
                )
            )
        return snaps

    async def _tx_fetch_kline_chunk(self, tx_sym: str, start_str: str, end_str: str) -> list[dict]:
        resp = await self.http.get(
            "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get",
            params={"param": f"{tx_sym},day,{start_str},{end_str},640,qfq"},
            timeout=10.0,
        )
        resp.raise_for_status()
        sym_data = resp.json().get("data", {}).get(tx_sym, {})
        rows = sym_data.get("qfqday") or sym_data.get("day") or []
        bars: list[dict] = []
        for row in rows:
            if not isinstance(row, list) or len(row) < 6:
                continue
            # Tencent order: [date, open, close, high, low, volume_in_hands]
            open_p = float(row[1])
            close_p = float(row[2])
            high_p = float(row[3])
            low_p = float(row[4])
            vol_shares = float(row[5]) * 100.0
            bars.append(
                {
                    "time": str(row[0])[:10],
                    "open": open_p,
                    "high": high_p,
                    "low": low_p,
                    "close": close_p,
                    "volume": vol_shares,
                    "amount": round(vol_shares * close_p, 2),
                }
            )
        return bars

    async def _tx_fetch_klines_5y(self, code: str) -> list[dict]:
        tx_sym = _to_tx_symbol(code)
        today = date.today()
        mid = today - timedelta(days=915)
        start = today - timedelta(days=365 * 5 + 10)
        chunk1, chunk2 = await asyncio.gather(
            self._tx_fetch_kline_chunk(tx_sym, start.isoformat(), mid.isoformat()),
            self._tx_fetch_kline_chunk(tx_sym, (mid + timedelta(days=1)).isoformat(), today.isoformat()),
        )
        by_date: dict[str, dict] = {}
        for b in (*chunk1, *chunk2):
            by_date[b["time"]] = b
        return [by_date[k] for k in sorted(by_date.keys())]

    async def _em_fetch_announcements(self, code: str, stock_name: str) -> list[StockEvent]:
        digits = normalize_thscode(code).split(".")[0]
        resp = await self.http.get(
            "https://np-anotice-stock.eastmoney.com/api/security/ann",
            params={
                "sr": "-1",
                "page_size": "50",
                "page_index": "1",
                "ann_type": "A",
                "stock_list": digits,
            },
            headers=EASTMONEY_HEADERS,
            timeout=10.0,
        )
        resp.raise_for_status()
        rows = resp.json().get("data", {}).get("list") or []
        events: list[StockEvent] = []
        for row in rows:
            title = str(row.get("title_ch") or row.get("title") or "").strip()
            if not title:
                continue
            cols = " ".join(str(c.get("column_name") or "") for c in (row.get("columns") or []))
            combined = f"{title} {cols}"
            if not any(kw in combined for kw in EVENT_KEYWORDS):
                continue
            dt = str(row.get("notice_date") or row.get("display_time") or "")[:10]
            if not dt:
                dt = date.today().isoformat()
            summary = f"[{cols.strip()}] {title}" if cols.strip() else title
            events.append(
                classify_event(
                    normalize_thscode(code),
                    stock_name,
                    dt,
                    title,
                    summary,
                    source="东方财富公告",
                )
            )
        return sort_and_dedup_events(events)

    # ------------------------------------------------------------------
    # Public Service Methods
    # ------------------------------------------------------------------
    async def search_stocks(self, query: str, limit: int = 10, force_demo: bool = False) -> list[StockSearchItem]:
        if force_demo:
            return search_demo_stocks(query, limit=limit)
        try:
            items = await self._em_search(query, limit=limit)
            if items:
                return items
        except Exception:
            pass
        return search_demo_stocks(query, limit=limit)

    async def get_stock_analysis(self, raw_code: str, force_demo: bool = False) -> StockAnalysisResponse:
        code = normalize_thscode(raw_code)
        if not force_demo:
            try:
                raw_bars, snapshots, raw_events = await asyncio.gather(
                    self._tx_fetch_klines_5y(code),
                    self._tx_fetch_snapshots([code]),
                    self._em_fetch_announcements(code, code),
                )
                if raw_bars:
                    snapshot = snapshots[0] if snapshots else generate_demo_snapshot(code, raw_bars)
                    stock_name = snapshot.name
                    events = [ev.model_copy(update={"stock_name": stock_name}) for ev in raw_events]
                    kline_bars, technicals = calculate_indicators(raw_bars)
                    risk_events = detect_recent_7d_risk_events(events)
                    return StockAnalysisResponse(
                        code=code,
                        name=stock_name,
                        data_source="eastmoney",
                        snapshot=snapshot,
                        klines=kline_bars,
                        technicals=technicals,
                        events=events,
                        has_recent_7d_risk=bool(risk_events),
                        recent_7d_risk_events=risk_events,
                        generated_at=datetime.now().isoformat(timespec="seconds"),
                    )
            except Exception as exc:
                if self.require_live:
                    raise HithinkAPIError(f"实时行情抓取失败: {exc}") from exc

        # Demo fallback only if live network is unreachable
        name, raw_bars = generate_demo_klines(code)
        snapshot = generate_demo_snapshot(code, raw_bars)
        events = generate_demo_events(code, raw_bars)
        kline_bars, technicals = calculate_indicators(raw_bars)
        risk_events = detect_recent_7d_risk_events(events)
        return StockAnalysisResponse(
            code=code,
            name=name,
            data_source="demo",
            snapshot=snapshot,
            klines=kline_bars,
            technicals=technicals,
            events=events,
            has_recent_7d_risk=bool(risk_events),
            recent_7d_risk_events=risk_events,
            generated_at=datetime.now().isoformat(timespec="seconds"),
        )

    async def get_batch_snapshots(self, raw_codes: list[str], force_demo: bool = False) -> BatchSnapshotsResponse:
        codes = list(dict.fromkeys(normalize_thscode(c) for c in raw_codes if c.strip()))
        if not force_demo:
            try:
                live_snaps = await self._tx_fetch_snapshots(codes)
                if live_snaps:
                    return BatchSnapshotsResponse(
                        data_source="eastmoney",
                        snapshots=live_snaps,
                        generated_at=datetime.now().isoformat(timespec="seconds"),
                    )
            except Exception:
                pass

        snaps = [generate_demo_snapshot(c) for c in codes]
        return BatchSnapshotsResponse(
            data_source="demo",
            snapshots=snaps,
            generated_at=datetime.now().isoformat(timespec="seconds"),
        )

    async def get_batch_events(self, raw_codes: list[str], force_demo: bool = False) -> BatchEventsResponse:
        codes = list(dict.fromkeys(normalize_thscode(c) for c in raw_codes if c.strip()))
        sem = asyncio.Semaphore(6)

        snap_map: dict[str, str] = {}
        if not force_demo:
            try:
                snaps = await self._tx_fetch_snapshots(codes)
                snap_map = {s.code: s.name for s in snaps}
            except Exception:
                pass

        async def _fetch_one(code: str) -> tuple[DataSourceType, list[StockEvent]]:
            async with sem:
                if not force_demo:
                    try:
                        name = snap_map.get(code, code)
                        evs = await self._em_fetch_announcements(code, name)
                        return ("eastmoney", evs)
                    except Exception:
                        pass
                return ("demo", generate_demo_events(code))

        results = await asyncio.gather(*[_fetch_one(c) for c in codes])
        all_events: list[StockEvent] = []
        unread_counts: dict[str, int] = {}
        data_source: DataSourceType = "demo"
        today = date.today()

        for src, evs in results:
            if src == "eastmoney":
                data_source = "eastmoney"
            all_events.extend(evs)
            for ev in evs:
                try:
                    ev_dt = datetime.strptime(ev.date[:10], "%Y-%m-%d").date()
                    if abs((today - ev_dt).days) <= 14 and (ev.sentiment != "中性" or ev.is_high_volatility):
                        unread_counts[ev.code] = unread_counts.get(ev.code, 0) + 1
                except ValueError:
                    pass

        merged_all = sort_and_dedup_events(all_events)
        return BatchEventsResponse(
            data_source=data_source,
            events=merged_all,
            unread_counts=unread_counts,
            generated_at=datetime.now().isoformat(timespec="seconds"),
        )
