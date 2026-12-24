from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI

from .consumer import StockTrackerConsumer
from .db import get_connection
from .ml_engine import (
    compute_rolling_avg_forecast,
    forecast_product_with_lgbm,
    train_anomaly_detector,
    train_lightgbm_forecaster,
)

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ml-service")

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
LGBM_PATH = MODELS_DIR / "lgbm_forecaster.joblib"
ISO_PATH = MODELS_DIR / "isolation_forest.joblib"
META_PATH = MODELS_DIR / "model_meta.joblib"


class ModelState:
    lgbm_model: Any = None
    iso_model: Any = None
    product_stats: dict[int, dict[str, float]] = {}
    last_trained_at: str | None = None

    def load_from_disk(self) -> None:
        if LGBM_PATH.exists():
            self.lgbm_model = joblib.load(LGBM_PATH)
        if ISO_PATH.exists():
            self.iso_model = joblib.load(ISO_PATH)
        if META_PATH.exists():
            meta = joblib.load(META_PATH)
            self.product_stats = meta.get("product_stats", {})
            self.last_trained_at = meta.get("last_trained_at")

    def save_to_disk(self) -> None:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        if self.lgbm_model is not None:
            joblib.dump(self.lgbm_model, LGBM_PATH)
        if self.iso_model is not None:
            joblib.dump(self.iso_model, ISO_PATH)
        joblib.dump(
            {
                "product_stats": self.product_stats,
                "last_trained_at": self.last_trained_at,
            },
            META_PATH,
        )


state = ModelState()


def get_anomaly_state() -> tuple[Any, dict[int, dict[str, float]]]:
    return state.iso_model, state.product_stats


consumer = StockTrackerConsumer(get_anomaly_state)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        state.load_from_disk()
        logger.info("Loaded ML artifacts (last_trained_at=%s)", state.last_trained_at)
    except Exception as exc:
        logger.warning("Could not load saved ML artifacts: %s", exc)
    consumer.start()
    yield
    await consumer.stop()


app = FastAPI(title="Techvisk ML Sidecar", version="1.0.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "modelLoaded": state.lgbm_model is not None or state.iso_model is not None,
        "lgbmLoaded": state.lgbm_model is not None,
        "isolationForestLoaded": state.iso_model is not None,
        "lastTrainedAt": state.last_trained_at,
    }


@app.post("/train")
def train() -> dict[str, Any]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, sku, name, current_stock, unit_price FROM products ORDER BY id ASC;"
            )
            products = cur.fetchall()

            cur.execute(
                """
                SELECT product_id, DATE(created_at AT TIME ZONE 'UTC') AS day,
                       SUM(ABS(delta))::float AS demand
                FROM stock_movements
                WHERE delta < 0
                GROUP BY product_id, DATE(created_at AT TIME ZONE 'UTC')
                ORDER BY product_id, day ASC;
                """
            )
            daily_rows = cur.fetchall()

            cur.execute(
                """
                SELECT product_id, ABS(delta)::float AS abs_delta
                FROM stock_movements
                WHERE delta < 0;
                """
            )
            movement_rows = cur.fetchall()

    df_daily = pd.DataFrame(daily_rows) if daily_rows else pd.DataFrame(
        columns=["product_id", "day", "demand"]
    )
    lgbm_model = train_lightgbm_forecaster(df_daily)

    df_movements = pd.DataFrame(movement_rows) if movement_rows else pd.DataFrame(
        columns=["product_id", "abs_delta"]
    )
    iso_model, product_stats = train_anomaly_detector(df_movements)

    state.lgbm_model = lgbm_model
    state.iso_model = iso_model
    state.product_stats = product_stats
    state.last_trained_at = datetime.now(timezone.utc).isoformat()
    state.save_to_disk()

    # Build per-product history map
    history_map: dict[int, list[tuple[pd.Timestamp, float]]] = {}
    if not df_daily.empty:
        for row in daily_rows:
            pid = int(row["product_id"])
            history_map.setdefault(pid, []).append(
                (pd.Timestamp(row["day"]), float(row["demand"]))
            )

    forecast_rows = []
    for p in products:
        pid = int(p["id"])
        stock = int(p["current_stock"])
        hist = history_map.get(pid, [])
        if lgbm_model is not None and len(hist) >= 14:
            pred = forecast_product_with_lgbm(lgbm_model, pid, hist, stock)
        else:
            pred = compute_rolling_avg_forecast([d for _, d in hist], stock)

        forecast_rows.append(
            (
                pid,
                pred["avg_daily_demand"],
                pred["predicted_7d_demand"],
                pred["days_until_stockout"],
                pred["recommended_reorder_qty"],
                pred["risk_level"],
                pred["model_used"],
            )
        )

    with get_connection() as conn:
        with conn.cursor() as cur:
            if forecast_rows:
                cur.executemany(
                    """
                    INSERT INTO product_stock_forecasts
                        (product_id, avg_daily_demand, predicted_7d_demand, days_until_stockout,
                         recommended_reorder_qty, risk_level, model_used, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (product_id) DO UPDATE SET
                        avg_daily_demand = EXCLUDED.avg_daily_demand,
                        predicted_7d_demand = EXCLUDED.predicted_7d_demand,
                        days_until_stockout = EXCLUDED.days_until_stockout,
                        recommended_reorder_qty = EXCLUDED.recommended_reorder_qty,
                        risk_level = EXCLUDED.risk_level,
                        model_used = EXCLUDED.model_used,
                        updated_at = NOW();
                    """,
                    forecast_rows,
                )
        conn.commit()

    return {
        "trained": True,
        "productsForecasted": len(forecast_rows),
        "lgbmUsed": lgbm_model is not None,
        "isolationForestUsed": iso_model is not None,
        "lastTrainedAt": state.last_trained_at,
    }


@app.get("/forecasts")
def get_forecasts() -> list[dict[str, Any]]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id AS "productId", p.sku, p.name, p.current_stock AS "currentStock",
                       GREATEST(5, CEIL(COALESCE(f.avg_daily_demand, 0) * 7))::int AS "reorderThreshold",
                       COALESCE(f.avg_daily_demand, 0)::float AS "avgDailyDemand",
                       COALESCE(f.predicted_7d_demand, 0)::float AS "predicted7dDemand",
                       f.days_until_stockout::float AS "daysUntilStockout",
                       COALESCE(f.recommended_reorder_qty, 0)::int AS "recommendedReorderQty",
                       COALESCE(f.risk_level, CASE WHEN p.current_stock <= 0 THEN 'CRITICAL' ELSE 'HEALTHY' END) AS "riskLevel",
                       COALESCE(f.model_used, 'rolling_avg_fallback') AS "modelUsed",
                       f.updated_at AS "updatedAt"
                FROM products p
                LEFT JOIN product_stock_forecasts f ON f.product_id = p.id
                ORDER BY
                    CASE COALESCE(f.risk_level, 'HEALTHY')
                        WHEN 'CRITICAL' THEN 0
                        WHEN 'WATCH' THEN 1
                        ELSE 2
                    END,
                    f.days_until_stockout ASC NULLS LAST,
                    p.id ASC;
                """
            )
            rows = cur.fetchall()
            for r in rows:
                if r.get("updatedAt") is not None:
                    r["updatedAt"] = r["updatedAt"].isoformat()
            return rows


@app.get("/anomalies")
def get_anomalies(limit: int = 50) -> list[dict[str, Any]]:
    safe_limit = min(max(1, limit), 200)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT a.id, a.product_id AS "productId", p.sku, p.name,
                       a.movement_delta AS "movementDelta",
                       a.baseline_daily_avg::float AS "baselineDailyAvg",
                       a.anomaly_score::float AS "anomalyScore",
                       a.reason, a.detected_at AS "detectedAt"
                FROM stock_anomalies a
                JOIN products p ON p.id = a.product_id
                ORDER BY a.detected_at DESC, a.id DESC
                LIMIT %s;
                """,
                (safe_limit,),
            )
            rows = cur.fetchall()
            for r in rows:
                if r.get("detectedAt") is not None:
                    r["detectedAt"] = r["detectedAt"].isoformat()
            return rows
