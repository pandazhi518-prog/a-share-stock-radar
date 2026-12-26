from __future__ import annotations

from datetime import date, timedelta
from fastapi.testclient import TestClient

from app.events import classify_event, detect_recent_7d_risk_events
from app.indicators import calculate_indicators
from app.main import app


def test_indicator_calculations():
    raw_bars = []
    base_date = date(2025, 1, 1)
    for i in range(100):
        c = 100.0 + i * 0.5 + (2.0 if i % 5 == 0 else -1.0)
        raw_bars.append(
            {
                "time": (base_date + timedelta(days=i)).isoformat(),
                "open": c - 0.5,
                "high": c + 1.8,
                "low": c - 1.6,
                "close": c,
                "volume": 100000 + i * 1000,
                "amount": (100000 + i * 1000) * c,
            }
        )
    klines, summary = calculate_indicators(raw_bars)
    assert len(klines) == 100
    assert klines[4].ma5 is not None
    assert klines[19].ma20 is not None
    assert klines[59].ma60 is not None
    assert klines[25].macd_dif is not None
    assert klines[14].rsi14 is not None
    assert klines[19].atr20 is not None
    assert summary.latest_ma5 is not None
    assert summary.latest_ma20 is not None
    assert summary.latest_ma60 is not None
    assert summary.latest_atr20 is not None and summary.latest_atr20 > 0
    assert summary.support_level < summary.resistance_level


def test_event_classification_and_7d_risk():
    today = date.today()
    ev_reduce = classify_event(
        "600519.SH", "贵州茅台", (today - timedelta(days=2)).isoformat(), "大股东减持计划公告"
    )
    assert ev_reduce.category == "insider_buyback"
    assert ev_reduce.chart_badge == "减"
    assert ev_reduce.sentiment == "风险"
    assert ev_reduce.is_high_volatility is True

    ev_div = classify_event(
        "600519.SH", "贵州茅台", (today - timedelta(days=30)).isoformat(), "年度分红除权除息公告"
    )
    assert ev_div.category == "dividend"
    assert ev_div.chart_badge == "息"
    assert ev_div.sentiment == "利好"
    assert ev_div.is_high_volatility is False

    ev_unlock = classify_event(
        "300750.SZ", "宁德时代", (today + timedelta(days=4)).isoformat(), "限售股上市流通解禁提示"
    )
    assert ev_unlock.category == "lockup_unlock"
    assert ev_unlock.chart_badge == "解"
    assert ev_unlock.sentiment == "风险"
    assert ev_unlock.is_high_volatility is True

    risks = detect_recent_7d_risk_events([ev_reduce, ev_div, ev_unlock], reference_date=today)
    assert len(risks) == 2


def test_fastapi_endpoints():
    with TestClient(app) as client:
        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        assert r_health.json()["stateless"] is True

        r_search = client.get("/api/stocks/search", params={"q": "600519"})
        assert r_search.status_code == 200
        items = r_search.json()
        assert any(it["code"] == "600519.SH" for it in items)

        r_analysis = client.get("/api/stocks/600519/analysis")
        assert r_analysis.status_code == 200
        data = r_analysis.json()
        assert data["code"] == "600519.SH"
        assert len(data["klines"]) > 1000  # ~5 years of daily trading bars
        assert data["technicals"]["latest_ma5"] is not None
        assert data["technicals"]["latest_ma20"] is not None
        assert data["technicals"]["latest_ma60"] is not None
        assert data["technicals"]["latest_atr20"] is not None
        assert len(data["events"]) >= 5

        r_batch_snaps = client.post(
            "/api/stocks/snapshots/batch",
            json={"codes": ["600519.SH", "300750.SZ", "000001"]},
        )
        assert r_batch_snaps.status_code == 200
        assert len(r_batch_snaps.json()["snapshots"]) == 3

        r_batch_events = client.post(
            "/api/stocks/events/batch",
            json={"codes": ["600519.SH", "300750.SZ"]},
        )
        assert r_batch_events.status_code == 200
        events = r_batch_events.json()["events"]
        assert len(events) > 10
        # Verify sorted descending by date
        dates = [e["date"] for e in events]
        assert dates == sorted(dates, reverse=True)
