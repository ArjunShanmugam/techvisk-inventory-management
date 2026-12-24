from __future__ import annotations

import argparse
import os
import random
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

from .db import get_connection

SYNTHETIC_REASON = "SYNTHETIC_HISTORY"


def seed_synthetic_history(days: int = 90, force: bool = False) -> dict[str, int]:
    """
    Deterministically backfills ~90 days of realistic daily demand into stock_movements
    tagged with reason='SYNTHETIC_HISTORY' so LightGBM has training data without
    corrupting real audit logs.
    """
    load_dotenv()
    rng = random.Random(42)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM stock_movements WHERE reason = %s;",
                (SYNTHETIC_REASON,),
            )
            existing = int(cur.fetchone()["cnt"])
            if existing > 0 and not force:
                return {"inserted": 0, "skipped_existing": existing}

            if force and existing > 0:
                cur.execute(
                    "DELETE FROM stock_movements WHERE reason = %s;",
                    (SYNTHETIC_REASON,),
                )

            cur.execute("SELECT id, unit_price FROM products ORDER BY id ASC;")
            products = cur.fetchall()
            if not products:
                conn.commit()
                return {"inserted": 0, "skipped_existing": 0}

            now = datetime.now(timezone.utc).replace(
                hour=12, minute=0, second=0, microsecond=0
            )
            rows: list[tuple[int, int, str, datetime]] = []

            for prod in products:
                pid = int(prod["id"])
                price = float(prod["unit_price"])
                # Lower-priced items turn over faster than high-ticket items
                base_daily = 4.0 if price < 500 else (2.2 if price < 3000 else 1.1)

                for days_ago in range(days, 0, -1):
                    ts = now - timedelta(days=days_ago)
                    weekday = ts.weekday()
                    # Realistic weekday/weekend variation
                    mult = 0.65 if weekday >= 5 else (1.2 if weekday in (1, 2, 3) else 1.0)
                    noise = rng.uniform(0.6, 1.4)
                    qty = max(1, int(round(base_daily * mult * noise)))
                    rows.append((pid, -qty, SYNTHETIC_REASON, ts))

            cur.executemany(
                """
                INSERT INTO stock_movements (product_id, delta, reason, created_at)
                VALUES (%s, %s, %s, %s);
                """,
                rows,
            )
            conn.commit()
            return {"inserted": len(rows), "skipped_existing": 0}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Seed deterministic 90-day synthetic demand history for ML training."
    )
    parser.add_argument("--days", type=int, default=90)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    result = seed_synthetic_history(days=args.days, force=args.force)
    print(f"Synthetic history seed complete: {result}")
