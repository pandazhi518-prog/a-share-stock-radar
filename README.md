# A 股多维实时分析终端（同花顺接口 · 前后端分离）

纯无状态实时后端（FastAPI + `asyncio` + 同花顺金融数据接口）与前端交易分析工作台（React + Tailwind CSS + TradingView Lightweight Charts v5），用户持仓与已读状态仅保存在浏览器 `localStorage` 中，不落盘到后端。

## 核心架构与功能

### 阶段一：纯无状态实时后端 (`backend/`)
- **无状态设计**：零本地数据库、零本地文件缓存，所有指标与事件聚合均在内存中实时计算。
- **同花顺金融数据接入**：通过环境变量 `HITHINK_FINANCE_API_KEY`（Header `X-api-key`）并发调用同花顺开放金融数据接口（默认 Base URL `https://fuyao.aicubes.cn`，可通过 `HITHINK_FINANCE_BASE_URL` 覆盖）。未配置 API Key 时自动进入内存模拟演示模式（返回 `data_source: "demo"`），配置后即无缝切换至实时数据（`data_source: "hithink"`）。
- **并发数据组装**：
  - `GET /api/stocks/{code}/analysis`：使用 `asyncio.gather` 并发拉取近 5 年前复权日线行情、实时快照、公司行动/分红除权、财报与动态公告，并在内存中计算 **MA5/20/60、MACD(12,26,9)、RSI(14)、20 日 ATR**、买卖点信号及支撑/压力位；事件按时间倒序自动打上 **【利好 / 中性 / 风险】** 标签并识别近 7 日高波动风险事件。
  - `POST /api/stocks/events/batch`：接收前端传入的持仓股票代码列表，通过 `asyncio` 并发聚合所有持股近期的动态事件流。
  - `POST /api/stocks/snapshots/batch`：批量获取自选股/持仓股最新实时快照。
  - `GET /api/stocks/search?q=...`：A 股代码/名称模糊搜索。

### 阶段二：前端交易分析主界面 (`frontend/`)
- **本地持仓隐私存储**：持仓（代码、成本价、股数）、自选股与事件已读状态全部仅存于浏览器 `localStorage`。
- **左侧栏**：持仓股 & 自选股列表，实时红涨绿跌涨跌幅、本地浮盈汇总，以及 **未读重要动态小红点** 提示。
- **中间主区**：
  - **5 年交互式 K 线图**（TradingView Lightweight Charts v5）：支持 3M/6M/1Y/3Y/5Y 缩放、MA5/20/60、买卖点信号、同步 MACD/RSI 副图；在 K 线对应日期打点标注历史动态事件（`增` / `减` / `购` / `会` / `息` / `解` / `绩`），悬停显示事件详情；联动绘制持仓成本线、补仓后成本线及 T0 参考买卖线。
  - **持股动态雷达 Tab**：聚合展示所有持仓股的股东大会、增减持/回购、分红除权、限售解禁、业绩/财报动态，支持按 **事件类型** 与 **风险等级（利好/中性/风险）** 筛选，点击跳转对应个股。
- **右侧工具区**：
  - **近 7 日高波动风险提醒条**：当前股票近 7 日存在减持、限售解禁或财报/业绩预告时自动在顶部警示。
  - **补仓计算器**：支持「按补仓金额计算」与「按目标成本反推」（按 A 股 100 股整手计算），实时在 K 线图绘制成本线。
  - **做 T0 价格引擎**：结合 20 日 ATR、支撑/压力位与 A 股实盘税费（佣金最低 5 元 + 卖出 0.05% 印花税 + 双向 0.001% 过户费），自动计算保本价差与正 T / 倒 T 参考买卖价及预估净收益。

---

## 快速启动

### 1. 启动后端（FastAPI）
```bash
cd backend
source .venv/bin/activate

# 接入同花顺实时接口（可选；不设置则默认使用内存模拟数据演示）
export HITHINK_FINANCE_API_KEY="你的同花顺API_KEY"
# 如需严格禁用演示兜底，可设置：export REQUIRE_LIVE_API=true

uvicorn app.main:app --reload --port 8000
```

运行后端测试：
```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v
```

### 2. 启动前端（React + Vite + Tailwind CSS）
需要本机安装 Node.js 18+：
```bash
cd frontend
npm install
npm run dev
```
启动后访问 `http://localhost:5173`（Vite 已配置 `/api` 代理至 `http://127.0.0.1:8000`）。
