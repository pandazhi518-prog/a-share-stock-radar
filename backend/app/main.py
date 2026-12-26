from __future__ import annotations

from contextlib import asynccontextmanager
import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .hithink_client import HithinkAPIError, HithinkFinanceClient
from .models import (
    BatchCodesRequest,
    BatchEventsResponse,
    BatchSnapshotsResponse,
    StockAnalysisResponse,
    StockSearchItem,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient() as http_client:
        app.state.hithink = HithinkFinanceClient(http_client)
        yield


app = FastAPI(
    title="A-Share Stateless Stock Analyzer API",
    description="纯无状态实时 A 股分析后端（接入同花顺金融数据接口，不落盘、不使用本地数据库或文件缓存）",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _client() -> HithinkFinanceClient:
    return app.state.hithink


STATIC_INDEX = Path(__file__).parent / "static" / "index.html"


@app.get("/", include_in_schema=False)
async def serve_frontend():
    return FileResponse(STATIC_INDEX)


@app.get("/api/health")
async def health():
    client = _client()
    return {
        "status": "ok",
        "stateless": True,
        "hithink_api_key_configured": client.has_api_key,
        "base_url": client.base_url,
        "require_live_api": os.getenv("REQUIRE_LIVE_API", "false").lower() == "true",
    }


@app.get("/api/stocks/search", response_model=list[StockSearchItem])
async def search_stocks(
    q: str = Query(default="", max_length=32),
    limit: int = Query(default=10, ge=1, le=30),
    demo: bool = Query(default=False),
):
    try:
        return await _client().search_stocks(q, limit=limit, force_demo=demo)
    except HithinkAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/stocks/{code}/analysis", response_model=StockAnalysisResponse)
async def get_stock_analysis(
    code: str,
    demo: bool = Query(default=False, description="Force in-memory simulated dataset"),
):
    try:
        return await _client().get_stock_analysis(code, force_demo=demo)
    except HithinkAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/stocks/snapshots/batch", response_model=BatchSnapshotsResponse)
async def get_batch_snapshots(payload: BatchCodesRequest):
    try:
        return await _client().get_batch_snapshots(payload.codes, force_demo=payload.demo)
    except HithinkAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/stocks/events/batch", response_model=BatchEventsResponse)
async def get_batch_events(payload: BatchCodesRequest):
    try:
        return await _client().get_batch_events(payload.codes, force_demo=payload.demo)
    except HithinkAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
