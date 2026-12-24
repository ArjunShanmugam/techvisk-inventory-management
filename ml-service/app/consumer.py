from __future__ import annotations

import asyncio
import json
import logging
import os
from typing import Any, Callable

import aio_pika

from .db import get_connection
from .ml_engine import classify_risk, score_stock_movement

logger = logging.getLogger("ml-service.consumer")

ORDERS_FANOUT_EXCHANGE = "orders.fanout"
ML_STOCK_TRACKER_QUEUE = "ml.stock_tracker.queue"


class StockTrackerConsumer:
    def __init__(
        self,
        get_model_state: Callable[[], tuple[Any, dict[int, dict[str, float]]]],
    ) -> None:
        self._get_model_state = get_model_state
        self._stop_event = asyncio.Event()
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _run_loop(self) -> None:
        rabbitmq_url = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672")
        backoff = 2

        while not self._stop_event.is_set():
            try:
                connection = await aio_pika.connect_robust(rabbitmq_url)
                async with connection:
                    channel = await connection.channel()
                    await channel.set_qos(prefetch_count=10)

                    exchange = await channel.declare_exchange(
                        ORDERS_FANOUT_EXCHANGE,
                        aio_pika.ExchangeType.FANOUT,
                        durable=True,
                    )
                    queue = await channel.declare_queue(
                        ML_STOCK_TRACKER_QUEUE,
                        durable=True,
                    )
                    await queue.bind(exchange, routing_key="")

                    logger.info(
                        "Connected to RabbitMQ; consuming %s bound to %s",
                        ML_STOCK_TRACKER_QUEUE,
                        ORDERS_FANOUT_EXCHANGE,
                    )
                    backoff = 2

                    async with queue.iterator() as queue_iter:
                        async for message in queue_iter:
                            if self._stop_event.is_set():
                                break
                            async with message.process(requeue=False):
                                await asyncio.to_thread(
                                    self._handle_payload, message.body
                                )
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.warning(
                    "RabbitMQ stock tracker disconnected (%s); retrying in %ss",
                    exc,
                    backoff,
                )
                try:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=backoff)
                except asyncio.TimeoutError:
                    pass
                backoff = min(backoff * 2, 30)

    def _handle_payload(self, body: bytes) -> None:
        try:
            event = json.loads(body.decode("utf-8"))
        except Exception as exc:
            logger.warning("Failed to parse ORDER_PLACED JSON: %s", exc)
            return

        if event.get("eventType") != "ORDER_PLACED":
            return

        event_id = event.get("eventId")
        data = event.get("data") or {}
        items = data.get("items") or []
        if not items:
            return

        iso_model, stats = self._get_model_state()

        for item in items:
            product_id = int(item.get("productId", 0))
            quantity = int(item.get("quantity", 0))
            if product_id <= 0 or quantity <= 0:
                continue

            movement_delta = -quantity
            self._refresh_product_forecast(product_id)

            is_anomalous, score, baseline_avg, reason = score_stock_movement(
                product_id=product_id,
                movement_delta=movement_delta,
                product_stats=stats.get(product_id),
                iso_model=iso_model,
            )

            if is_anomalous:
                logger.warning(
                    "Stock anomaly flagged: product=%s delta=%s baseline=%.2f score=%.4f (%s)",
                    product_id,
                    movement_delta,
                    baseline_avg,
                    score,
                    reason,
                )
                self._persist_anomaly(
                    event_id=event_id,
                    product_id=product_id,
                    movement_delta=movement_delta,
                    baseline_daily_avg=baseline_avg,
                    score=score,
                    reason=reason,
                )

    def _refresh_product_forecast(self, product_id: int) -> None:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT p.current_stock,
                           COALESCE(f.avg_daily_demand, 0)::float AS avg_daily_demand
                    FROM products p
                    LEFT JOIN product_stock_forecasts f ON f.product_id = p.id
                    WHERE p.id = %s;
                    """,
                    (product_id,),
                )
                row = cur.fetchone()
                if not row:
                    return

                stock = int(row["current_stock"])
                avg_daily = float(row["avg_daily_demand"])
                days_out = round(stock / avg_daily, 1) if avg_daily > 0 else None
                risk_level = classify_risk(stock, days_out)

                cur.execute(
                    """
                    INSERT INTO product_stock_forecasts
                        (product_id, avg_daily_demand, predicted_7d_demand, days_until_stockout,
                         recommended_reorder_qty, risk_level, model_used, updated_at)
                    VALUES (%s, %s, %s, %s, 0, %s, 'rolling_avg_fallback', NOW())
                    ON CONFLICT (product_id) DO UPDATE SET
                        days_until_stockout = EXCLUDED.days_until_stockout,
                        risk_level = EXCLUDED.risk_level,
                        updated_at = NOW();
                    """,
                    (product_id, avg_daily, round(avg_daily * 7.0, 2), days_out, risk_level),
                )
            conn.commit()

    def _persist_anomaly(
        self,
        event_id: str | None,
        product_id: int,
        movement_delta: int,
        baseline_daily_avg: float,
        score: float,
        reason: str,
    ) -> None:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO stock_anomalies
                        (event_id, product_id, movement_delta, baseline_daily_avg, anomaly_score, reason)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (event_id, product_id) DO NOTHING;
                    """,
                    (event_id, product_id, movement_delta, baseline_daily_avg, score, reason),
                )
            conn.commit()
