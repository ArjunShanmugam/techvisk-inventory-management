from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor
from sklearn.ensemble import IsolationForest


def classify_risk(current_stock: int, days_until_stockout: float | None) -> str:
    if current_stock <= 0:
        return "CRITICAL"
    if days_until_stockout is None:
        return "HEALTHY"
    if days_until_stockout <= 3.0:
        return "CRITICAL"
    if days_until_stockout <= 7.0:
        return "WATCH"
    return "HEALTHY"


def compute_rolling_avg_forecast(
    daily_demands: list[float],
    current_stock: int,
    horizon_days: int = 7,
    target_cover_days: int = 14,
) -> dict[str, Any]:
    """Deterministic 7-day rolling-average fallback for cold-start SKUs."""
    recent = [max(0.0, float(v)) for v in daily_demands[-7:]] if daily_demands else []
    avg_daily = round(float(np.mean(recent)), 2) if recent else 0.0
    predicted_7d = round(avg_daily * horizon_days, 2)
    days_out = round(current_stock / avg_daily, 1) if avg_daily > 0 else None
    reorder_qty = max(0, int(math.ceil(avg_daily * target_cover_days - current_stock)))
    risk_level = classify_risk(current_stock, days_out)

    return {
        "avg_daily_demand": avg_daily,
        "predicted_7d_demand": predicted_7d,
        "days_until_stockout": days_out,
        "recommended_reorder_qty": reorder_qty,
        "risk_level": risk_level,
        "model_used": "rolling_avg_fallback",
    }


def build_daily_features(df_daily: pd.DataFrame) -> pd.DataFrame:
    """Build time-series tabular features per product_id and date."""
    df = df_daily.sort_values(["product_id", "day"]).copy()
    df["day_of_week"] = pd.to_datetime(df["day"]).dt.dayofweek
    df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)

    grouped = df.groupby("product_id")["demand"]
    df["lag_1"] = grouped.shift(1).fillna(0.0)
    df["lag_7"] = grouped.shift(7).fillna(0.0)
    df["rolling_7d_mean"] = (
        grouped.transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean()).fillna(0.0)
    )
    df["rolling_14d_mean"] = (
        grouped.transform(lambda s: s.shift(1).rolling(14, min_periods=1).mean()).fillna(0.0)
    )
    return df


FEATURE_COLS = [
    "product_id",
    "day_of_week",
    "is_weekend",
    "lag_1",
    "lag_7",
    "rolling_7d_mean",
    "rolling_14d_mean",
]


def train_lightgbm_forecaster(df_daily: pd.DataFrame) -> LGBMRegressor | None:
    if df_daily.empty or len(df_daily) < 30:
        return None

    feat_df = build_daily_features(df_daily)
    X = feat_df[FEATURE_COLS]
    y = feat_df["demand"].astype(float)

    model = LGBMRegressor(
        n_estimators=80,
        learning_rate=0.05,
        max_depth=4,
        num_leaves=15,
        min_child_samples=5,
        random_state=42,
        verbose=-1,
    )
    model.fit(X, y)
    return model


def forecast_product_with_lgbm(
    model: LGBMRegressor,
    product_id: int,
    history: list[tuple[pd.Timestamp, float]],
    current_stock: int,
    horizon_days: int = 7,
    target_cover_days: int = 14,
) -> dict[str, Any]:
    if len(history) < 14:
        return compute_rolling_avg_forecast(
            [d for _, d in history],
            current_stock=current_stock,
            horizon_days=horizon_days,
            target_cover_days=target_cover_days,
        )

    demands = [max(0.0, float(d)) for _, d in sorted(history, key=lambda x: x[0])]
    last_day = max(ts for ts, _ in history)
    preds: list[float] = []

    for step in range(1, horizon_days + 1):
        next_day = last_day + pd.Timedelta(days=step)
        dow = int(next_day.dayofweek)
        is_wknd = 1 if dow >= 5 else 0
        lag_1 = demands[-1] if demands else 0.0
        lag_7 = demands[-7] if len(demands) >= 7 else lag_1
        r7 = float(np.mean(demands[-7:])) if demands else 0.0
        r14 = float(np.mean(demands[-14:])) if demands else 0.0

        row = pd.DataFrame(
            [
                {
                    "product_id": product_id,
                    "day_of_week": dow,
                    "is_weekend": is_wknd,
                    "lag_1": lag_1,
                    "lag_7": lag_7,
                    "rolling_7d_mean": r7,
                    "rolling_14d_mean": r14,
                }
            ]
        )
        pred = max(0.0, float(model.predict(row)[0]))
        preds.append(pred)
        demands.append(pred)

    predicted_7d = round(float(np.sum(preds)), 2)
    avg_daily = round(predicted_7d / horizon_days, 2)
    days_out = round(current_stock / avg_daily, 1) if avg_daily > 0 else None
    reorder_qty = max(0, int(math.ceil(avg_daily * target_cover_days - current_stock)))
    risk_level = classify_risk(current_stock, days_out)

    return {
        "avg_daily_demand": avg_daily,
        "predicted_7d_demand": predicted_7d,
        "days_until_stockout": days_out,
        "recommended_reorder_qty": reorder_qty,
        "risk_level": risk_level,
        "model_used": "lightgbm",
    }


def train_anomaly_detector(
    df_movements: pd.DataFrame,
) -> tuple[IsolationForest | None, dict[int, dict[str, float]]]:
    """Train IsolationForest on per-product stock deductions (abs(delta)) and compute baseline stats."""
    stats: dict[int, dict[str, float]] = {}
    if df_movements.empty:
        return None, stats

    for pid, grp in df_movements.groupby("product_id"):
        mag = grp["abs_delta"].astype(float)
        mean_q = float(mag.mean())
        std_q = float(mag.std(ddof=0)) if len(mag) > 1 else 0.0
        stats[int(pid)] = {
            "mean": round(mean_q, 4),
            "std": round(std_q, 4),
            "max": float(mag.max()),
            "count": float(len(mag)),
        }

    if len(df_movements) < 20:
        return None, stats

    features = df_movements[["product_id", "abs_delta"]].astype(float).copy()
    iso = IsolationForest(
        n_estimators=100,
        contamination=0.05,
        random_state=42,
    )
    iso.fit(features[["product_id", "abs_delta"]])
    return iso, stats


def score_stock_movement(
    product_id: int,
    movement_delta: int,
    product_stats: dict[str, float] | None = None,
    iso_model: IsolationForest | None = None,
) -> tuple[bool, float, float, str]:
    """
    Score a per-product stock movement deduction using IsolationForest + Z-score fallback.
    Returns (is_anomalous, anomaly_score, baseline_daily_avg, reason).
    """
    mag = float(abs(movement_delta))
    mean_q = product_stats["mean"] if product_stats else 3.0
    raw_std = product_stats["std"] if product_stats else 0.0
    effective_std = raw_std if raw_std > 0.25 else max(1.0, mean_q * 0.5)
    z_score = (mag - mean_q) / effective_std

    if iso_model is not None:
        X = pd.DataFrame([{"product_id": float(product_id), "abs_delta": mag}])
        pred = int(iso_model.predict(X)[0])
        decision = float(iso_model.decision_function(X)[0])
        norm_score = round(max(0.0, -decision) + max(0.0, z_score / 10.0), 4)
        if pred == -1 and (z_score >= 2.5 or mag >= max(15.0, mean_q * 3.0)):
            return (
                True,
                norm_score,
                round(mean_q, 2),
                f"IsolationForest stock spike (delta={movement_delta}, baseline_avg={mean_q:.1f}, z={z_score:.2f})",
            )
        if z_score >= 3.5:
            return (
                True,
                round(z_score, 4),
                round(mean_q, 2),
                f"Extreme stock burn spike (delta={movement_delta}, baseline_avg={mean_q:.1f}, z={z_score:.2f})",
            )
        return False, norm_score, round(mean_q, 2), "Normal stock movement"

    if z_score >= 3.0 or (product_stats is None and mag >= 25):
        return (
            True,
            round(z_score, 4),
            round(mean_q, 2),
            f"Z-score fallback stock spike (delta={movement_delta}, baseline_avg={mean_q:.1f}, z={z_score:.2f})",
        )
    return False, round(max(0.0, z_score), 4), round(mean_q, 2), "Normal stock movement"
