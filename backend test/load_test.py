r"""
Predicta AI Backend Baseline / Load Test (100 Virtual Users for 1 Minute)

Spawns 100 concurrent async virtual users against the FastAPI backend for
60 seconds (configurable via --users / --duration), measures Requests Per Second
(RPS) and Min / Average / P95 / Max response times, prints results in the
terminal, and saves a formatted Excel report (`load_test_results.xlsx`) in
`backend test/`.

Usage:
    .\.venv\Scripts\python.exe "backend test/load_test.py"
"""

from __future__ import annotations

import argparse
import asyncio
import datetime
import io
import socket
import statistics
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from unittest.mock import patch

import httpx
import uvicorn
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.auth import AuthenticatedUser, require_active_user  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

EXCEL_OUTPUT_PATH = SCRIPT_DIR / "load_test_results.xlsx"


@dataclass
class EndpointStats:
    name: str
    latencies_ms: list[float] = field(default_factory=list)
    success: int = 0
    errors: int = 0


class _FakeResponse:
    def __init__(self, data: Any = None, count: int = 0) -> None:
        self.data = data
        self.count = count


class _FakeQuery:
    def __init__(self, table_name: str) -> None:
        self.table_name = table_name

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, *_args, **_kwargs):
        return self

    def is_(self, *_args, **_kwargs):
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def maybe_single(self):
        return self

    def execute(self) -> _FakeResponse:
        if self.table_name == "datasets":
            return _FakeResponse([{"id": "ds-1", "filename": "sample.csv", "row_count": 30, "column_count": 4}], count=1)
        if self.table_name == "machine_learning_models":
            return _FakeResponse([{"id": "mdl-1", "name": "segments", "problem_type": "regression", "algorithm": "linear"}], count=1)
        return _FakeResponse([], count=0)


class _FakeSupabase:
    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(name)


def _get_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _start_embedded_uvicorn(port: int) -> tuple[uvicorn.Server, threading.Thread]:
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.perf_counter() + 15.0
    while not server.started and time.perf_counter() < deadline:
        time.sleep(0.05)
    # Wait until the HTTP socket is actively accepting /api/v1/health
    while time.perf_counter() < deadline:
        try:
            r = httpx.get(f"http://127.0.0.1:{port}{settings.api_v1_prefix}/health", timeout=2.0)
            if r.status_code == 200:
                break
        except Exception:
            time.sleep(0.05)
    return server, thread


async def _virtual_user(
    user_idx: int,
    client: httpx.AsyncClient,
    stop_at: float,
    stats_map: dict[str, EndpointStats],
) -> None:
    prefix = settings.api_v1_prefix
    sample_csv = b"a,b,target\n1,2,3\n4,5,6\n"
    routes = [
        ("GET /health", "GET", f"{prefix}/health"),
        ("GET /dashboard", "GET", f"{prefix}/dashboard"),
        ("GET /ml/models", "GET", f"{prefix}/ml/models"),
        ("GET /reports", "GET", f"{prefix}/reports"),
        ("POST /datasets/validate", "POST_CSV", f"{prefix}/datasets/validate"),
    ]
    step = user_idx % len(routes)

    while time.perf_counter() < stop_at:
        label, method, url = routes[step % len(routes)]
        step += 1
        t0 = time.perf_counter()
        try:
            if method == "GET":
                resp = await client.get(url)
            else:
                resp = await client.post(url, files={"file": ("load.csv", io.BytesIO(sample_csv), "text/csv")})
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            st = stats_map[label]
            st.latencies_ms.append(elapsed_ms)
            if 200 <= resp.status_code < 400:
                st.success += 1
            else:
                st.errors += 1
        except Exception:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            st = stats_map[label]
            st.latencies_ms.append(elapsed_ms)
            st.errors += 1
        await asyncio.sleep(0.03)


async def run_load_test(base_url: str, virtual_users: int, duration_s: int) -> tuple[dict[str, EndpointStats], float]:
    stats_map = {
        "GET /health": EndpointStats("GET /health"),
        "GET /dashboard": EndpointStats("GET /dashboard"),
        "GET /ml/models": EndpointStats("GET /ml/models"),
        "GET /reports": EndpointStats("GET /reports"),
        "POST /datasets/validate": EndpointStats("POST /datasets/validate"),
    }

    limits = httpx.Limits(max_connections=virtual_users + 20, max_keepalive_connections=virtual_users)
    start_time = time.perf_counter()
    stop_at = start_time + duration_s

    async with httpx.AsyncClient(base_url=base_url, timeout=30.0, limits=limits) as client:
        tasks = [
            asyncio.create_task(_virtual_user(i, client, stop_at, stats_map))
            for i in range(virtual_users)
        ]

        while time.perf_counter() < stop_at:
            await asyncio.sleep(min(10.0, max(0.1, stop_at - time.perf_counter())))
            elapsed = time.perf_counter() - start_time
            total_reqs = sum(s.success + s.errors for s in stats_map.values())
            all_lats = [lat for s in stats_map.values() for lat in s.latencies_ms]
            avg_ms = statistics.mean(all_lats) if all_lats else 0.0
            err_cnt = sum(s.errors for s in stats_map.values())
            rps = total_reqs / elapsed if elapsed > 0 else 0.0
            print(
                f"[{elapsed:5.1f}s/{duration_s}s] Total Req: {total_reqs:6d} | "
                f"RPS: {rps:7.2f} req/s | Avg: {avg_ms:6.2f} ms | Errors: {err_cnt}"
            )

        await asyncio.gather(*tasks)

    total_elapsed = time.perf_counter() - start_time
    return stats_map, total_elapsed


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, int(len(sorted_vals) * pct))
    return sorted_vals[idx]


def save_load_results_to_excel(
    stats_map: dict[str, EndpointStats],
    virtual_users: int,
    total_elapsed: float,
    output_path: Path,
) -> None:
    wb = Workbook()
    ws_sum = wb.active
    ws_sum.title = "Summary"

    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    all_lats = sorted(lat for s in stats_map.values() for lat in s.latencies_ms)
    total_ok = sum(s.success for s in stats_map.values())
    total_err = sum(s.errors for s in stats_map.values())
    total_reqs = total_ok + total_err
    rps = round(total_reqs / total_elapsed, 2) if total_elapsed > 0 else 0.0

    ws_sum["A1"] = "Predicta AI — Baseline Load Test Report"
    ws_sum["A1"].font = Font(bold=True, size=14, color="0F172A")

    meta = [
        ("Run Timestamp", datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        ("Virtual Users", virtual_users),
        ("Duration (s)", round(total_elapsed, 2)),
        ("Total Requests", total_reqs),
        ("Successful Requests", total_ok),
        ("Failed Requests", total_err),
        ("Requests Per Second (RPS)", f"{rps} req/sec"),
        ("Min Response Time (ms)", round(min(all_lats), 2) if all_lats else 0.0),
        ("Average Response Time (ms)", round(statistics.mean(all_lats), 2) if all_lats else 0.0),
        ("P95 Response Time (ms)", round(_percentile(all_lats, 0.95), 2)),
        ("Max Response Time (ms)", round(max(all_lats), 2) if all_lats else 0.0),
    ]
    for idx, (k, v) in enumerate(meta, start=3):
        c1 = ws_sum.cell(row=idx, column=1, value=k)
        c2 = ws_sum.cell(row=idx, column=2, value=v)
        c1.font = Font(bold=True)
        c1.border = thin_border
        c2.border = thin_border

    ws_sum.column_dimensions["A"].width = 30
    ws_sum.column_dimensions["B"].width = 30

    ws_ep = wb.create_sheet(title="Endpoint Breakdown")
    headers = ["Endpoint", "Requests", "Success", "Errors", "RPS", "Min (ms)", "Avg (ms)", "P95 (ms)", "Max (ms)"]
    for col_idx, h in enumerate(headers, start=1):
        c = ws_ep.cell(row=1, column=col_idx, value=h)
        c.fill = header_fill
        c.font = header_font
        c.alignment = Alignment(horizontal="center")
        c.border = thin_border

    for row_idx, st in enumerate(stats_map.values(), start=2):
        lats = sorted(st.latencies_ms)
        reqs = st.success + st.errors
        vals = [
            st.name,
            reqs,
            st.success,
            st.errors,
            round(reqs / total_elapsed, 2) if total_elapsed > 0 else 0.0,
            round(min(lats), 2) if lats else 0.0,
            round(statistics.mean(lats), 2) if lats else 0.0,
            round(_percentile(lats, 0.95), 2),
            round(max(lats), 2) if lats else 0.0,
        ]
        for col_idx, val in enumerate(vals, start=1):
            c = ws_ep.cell(row=row_idx, column=col_idx, value=val)
            c.border = thin_border
            if col_idx > 1:
                c.alignment = Alignment(horizontal="center")

    for idx, width in enumerate([26, 12, 12, 12, 12, 12, 12, 12, 12], start=1):
        ws_ep.column_dimensions[get_column_letter(idx)].width = width

    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output_path)


def main() -> int:
    parser = argparse.ArgumentParser(description="Predicta AI Baseline Load Test")
    parser.add_argument("--users", type=int, default=100, help="Concurrent virtual users (default: 100)")
    parser.add_argument("--duration", type=int, default=60, help="Duration in seconds (default: 60)")
    args = parser.parse_args()

    port = _get_free_port()
    base_url = f"http://127.0.0.1:{port}"
    server = None

    print("=" * 80)
    print("Predicta AI Baseline Load Test")
    print(f"Virtual Users : {args.users}")
    print(f"Duration      : {args.duration}s")
    print(f"Target URL    : {base_url}")
    print(f"Excel Report  : {EXCEL_OUTPUT_PATH}")
    print("=" * 80)

    try:
        app.dependency_overrides[require_active_user] = lambda: AuthenticatedUser(id="load-user", email="load@predicta.ai")
        fake_db = _FakeSupabase()
        with (
            patch("app.routes.dashboard.get_supabase_admin", return_value=fake_db),
            patch("app.routes.ml.get_supabase_admin", return_value=fake_db),
            patch("app.routes.reports.get_supabase_admin", return_value=fake_db),
        ):
            server, _thread = _start_embedded_uvicorn(port)
            stats_map, total_elapsed = asyncio.run(run_load_test(base_url, args.users, args.duration))
    finally:
        app.dependency_overrides.clear()
        if server is not None:
            server.should_exit = True

    all_lats = sorted(lat for s in stats_map.values() for lat in s.latencies_ms)
    total_ok = sum(s.success for s in stats_map.values())
    total_err = sum(s.errors for s in stats_map.values())
    total_reqs = total_ok + total_err
    rps = total_reqs / total_elapsed if total_elapsed > 0 else 0.0

    save_load_results_to_excel(stats_map, args.users, total_elapsed, EXCEL_OUTPUT_PATH)

    print("=" * 80)
    print(f"TOTAL REQUESTS : {total_reqs} (Success: {total_ok}, Errors: {total_err})")
    print(f"THROUGHPUT     : {rps:.2f} req/sec")
    print(
        f"RESPONSE TIME  : Min={min(all_lats):.2f} ms | Avg={statistics.mean(all_lats):.2f} ms | "
        f"P95={_percentile(all_lats, 0.95):.2f} ms | Max={max(all_lats):.2f} ms"
    )
    print(f"Excel report saved to: {EXCEL_OUTPUT_PATH}")
    print("=" * 80)
    error_rate = (total_err / total_reqs) if total_reqs else 1.0
    return 0 if (total_reqs > 0 and error_rate <= 0.01) else 1


if __name__ == "__main__":
    raise SystemExit(main())
