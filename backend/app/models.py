from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


EventCategory = Literal[
    "insider_buyback",      # 增持/减持/回购
    "shareholder_meeting",  # 股东大会
    "dividend",             # 分红除权
    "lockup_unlock",        # 限售解禁
    "earnings",             # 业绩预告/财报
]

SentimentTag = Literal["利好", "中性", "风险"]


class StockSearchItem(BaseModel):
    code: str = Field(..., description="Standardized ticker code, e.g. 600519.SH")
    name: str
    market: str = Field(default="SH")


class StockSnapshot(BaseModel):
    code: str
    name: str
    price: float
    prev_close: float
    open: float
    high: float
    low: float
    change: float
    change_pct: float
    volume: float
    amount: float
    turnover_rate: Optional[float] = None
    timestamp: str


class KlineBar(BaseModel):
    time: str  # YYYY-MM-DD
    open: float
    high: float
    low: float
    close: float
    volume: float
    amount: Optional[float] = None
    ma5: Optional[float] = None
    ma20: Optional[float] = None
    ma60: Optional[float] = None
    macd_dif: Optional[float] = None
    macd_dea: Optional[float] = None
    macd_hist: Optional[float] = None
    rsi14: Optional[float] = None
    atr20: Optional[float] = None
    signal: Optional[Literal["buy", "sell"]] = None


class TechnicalSummary(BaseModel):
    latest_ma5: Optional[float] = None
    latest_ma20: Optional[float] = None
    latest_ma60: Optional[float] = None
    latest_rsi14: Optional[float] = None
    latest_atr20: Optional[float] = None
    latest_macd_dif: Optional[float] = None
    latest_macd_dea: Optional[float] = None
    latest_macd_hist: Optional[float] = None
    support_level: float
    resistance_level: float
    pivot_price: float
    recent_20d_low: float
    recent_20d_high: float


class StockEvent(BaseModel):
    id: str
    code: str
    stock_name: str
    date: str  # YYYY-MM-DD
    title: str
    summary: str
    category: EventCategory
    category_label: str
    sub_type: str  # e.g. 增持, 减持, 回购, 股东大会, 分红除权, 限售解禁, 业绩预告, 财报
    chart_badge: str  # 单字图标: 增 / 减 / 购 / 会 / 息 / 解 / 绩
    sentiment: SentimentTag  # 利好 / 中性 / 风险
    is_high_volatility: bool = False
    source: str = "同花顺公告"


DataSourceType = Literal["hithink", "eastmoney", "demo"]


class StockAnalysisResponse(BaseModel):
    code: str
    name: str
    data_source: DataSourceType
    snapshot: StockSnapshot
    klines: list[KlineBar]
    technicals: TechnicalSummary
    events: list[StockEvent]
    has_recent_7d_risk: bool
    recent_7d_risk_events: list[StockEvent]
    generated_at: str


class BatchCodesRequest(BaseModel):
    codes: list[str] = Field(..., min_length=1, max_length=50)
    demo: bool = False


class BatchSnapshotsResponse(BaseModel):
    data_source: DataSourceType
    snapshots: list[StockSnapshot]
    generated_at: str


class BatchEventsResponse(BaseModel):
    data_source: DataSourceType
    events: list[StockEvent]
    unread_counts: dict[str, int]
    generated_at: str
