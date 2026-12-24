import pandas as pd

from app.ml_engine import (
    compute_rolling_avg_forecast,
    score_stock_movement,
    train_anomaly_detector,
)


def test_rolling_avg_cold_start_fallback():
    res = compute_rolling_avg_forecast([4.0, 5.0, 3.0, 4.0, 4.0, 2.0, 6.0], current_stock=12)
    assert res["model_used"] == "rolling_avg_fallback"
    assert res["avg_daily_demand"] == 4.0
    assert res["predicted_7d_demand"] == 28.0
    assert res["days_until_stockout"] == 3.0
    assert res["risk_level"] == "CRITICAL"
    assert res["recommended_reorder_qty"] == 44


def test_z_score_fallback_stock_anomaly_flagging():
    stats = {"mean": 2.0, "std": 0.8, "max": 4.0, "count": 15.0}
    normal_flag, _, _, _ = score_stock_movement(
        product_id=15, movement_delta=-2, product_stats=stats, iso_model=None
    )
    assert normal_flag is False

    spike_flag, score, baseline_avg, reason = score_stock_movement(
        product_id=15, movement_delta=-50, product_stats=stats, iso_model=None
    )
    assert spike_flag is True
    assert score >= 3.0
    assert baseline_avg == 2.0
    assert "Z-score" in reason


def test_isolation_forest_stock_anomaly_flagging():
    rows = [{"product_id": 15, "abs_delta": q} for q in ([1, 2, 2, 3, 2, 1, 2, 3] * 4)]
    df = pd.DataFrame(rows)
    iso_model, stats = train_anomaly_detector(df)
    assert iso_model is not None

    normal_flag, _, _, _ = score_stock_movement(
        product_id=15, movement_delta=-2, product_stats=stats[15], iso_model=iso_model
    )
    assert normal_flag is False

    outlier_flag, score, baseline_avg, reason = score_stock_movement(
        product_id=15, movement_delta=-50, product_stats=stats[15], iso_model=iso_model
    )
    assert outlier_flag is True
    assert score > 0
    assert baseline_avg == 2.0
    assert "IsolationForest" in reason or "stock" in reason.lower()
