import asyncio
import time
from types import SimpleNamespace

import httpx
import pytest

from app.auth import AuthenticatedUser, require_active_user
from app.main import app
from app.routes import admin, dashboard, datasets


class FakeQuery:
    def __init__(self, data, count, calls, delay=0):
        self.data = data
        self.count = count
        self.calls = calls
        self.delay = delay

    def select(self, *args, **kwargs):
        self.calls.append(("select", args, kwargs))
        return self

    def eq(self, column, value):
        self.calls.append(("eq", column, value))
        return self

    def is_(self, column, value):
        self.calls.append(("is", column, value))
        return self

    def order(self, column, desc=False):
        self.calls.append(("order", column, desc))
        return self

    def range(self, start, end):
        self.calls.append(("range", start, end))
        return self

    def limit(self, value):
        self.calls.append(("limit", value))
        return self

    def execute(self):
        if self.delay:
            time.sleep(self.delay)
        return SimpleNamespace(data=self.data, count=self.count)


class FakeClient:
    def __init__(self, data=None, count=0, delay=0):
        self.data = data or []
        self.count = count
        self.delay = delay
        self.calls = []

    def table(self, name):
        self.calls.append(("table", name))
        return FakeQuery(self.data, self.count, self.calls, delay=self.delay)


USER = AuthenticatedUser(id="user-id", email="user@example.com")


@pytest.mark.parametrize(
    ("include_processed", "expect_filter"),
    [(False, True), (True, False)],
)
def test_dataset_list_processed_filter_is_opt_in(
    monkeypatch,
    include_processed,
    expect_filter,
):
    client = FakeClient(data=[{"id": "dataset-id"}], count=1)
    monkeypatch.setattr(datasets, "get_supabase_admin", lambda: client)

    result = datasets.list_datasets(
        limit=10,
        offset=20,
        include_processed=include_processed,
        user=USER,
    )

    assert result == {
        "items": [{"id": "dataset-id"}],
        "limit": 10,
        "offset": 20,
        "total": 1,
    }
    assert ("eq", "owner_id", USER.id) in client.calls
    assert ("is", "deleted_at", "null") in client.calls
    assert (("eq", "is_processed", False) in client.calls) is expect_filter
    assert ("range", 20, 29) in client.calls


@pytest.mark.parametrize("endpoint", [admin.admin_jobs, admin.audit_logs])
def test_admin_lists_return_paginated_totals(monkeypatch, endpoint):
    client = FakeClient(data=[{"id": "row-id"}], count=41)
    monkeypatch.setattr(admin, "get_supabase_admin", lambda: client)

    result = endpoint(limit=10, offset=20, user=USER)

    assert result == {
        "items": [{"id": "row-id"}],
        "limit": 10,
        "offset": 20,
        "total": 41,
    }
    assert ("range", 20, 29) in client.calls


def test_model_chart_openapi_uses_typed_response_schemas():
    schema = app.openapi()
    paths = schema["paths"]

    feature_ref = paths[
        "/api/v1/ml/models/{model_id}/feature-importance"
    ]["get"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]
    actual_ref = paths[
        "/api/v1/ml/models/{model_id}/actual-vs-predicted"
    ]["get"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"]

    components = schema["components"]["schemas"]
    feature_response = components[feature_ref.rsplit("/", 1)[1]]
    actual_response = components[actual_ref.rsplit("/", 1)[1]]
    assert set(feature_response["properties"]) == {
        "model_id",
        "items",
        "method",
        "scoring",
        "evaluation_rows",
        "sample_size",
    }
    assert set(actual_response["properties"]) == {
        "model_id",
        "target",
        "items",
        "evaluation_rows",
        "sample_size",
    }
    feature_item_ref = feature_response["properties"]["items"]["items"]["$ref"]
    actual_item_ref = actual_response["properties"]["items"]["items"]["$ref"]
    assert set(components[feature_item_ref.rsplit("/", 1)[1]]["properties"]) == {
        "feature",
        "importance",
        "std",
    }
    assert set(components[actual_item_ref.rsplit("/", 1)[1]]["properties"]) == {
        "actual",
        "predicted",
    }


def test_slow_dashboard_database_calls_do_not_block_health_endpoint(monkeypatch):
    client = FakeClient(data=[], count=0, delay=0.12)
    monkeypatch.setattr(dashboard, "get_supabase_admin", lambda: client)
    monkeypatch.setitem(app.dependency_overrides, require_active_user, lambda: USER)

    async def request_dashboard_and_health():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as api:
            dashboard_request = asyncio.create_task(api.get("/api/v1/dashboard"))
            await asyncio.sleep(0.02)
            health_started = time.perf_counter()
            health_response = await api.get("/api/v1/health")
            health_elapsed = time.perf_counter() - health_started
            dashboard_response = await dashboard_request
        return dashboard_response, health_response, health_elapsed

    dashboard_response, health_response, health_elapsed = asyncio.run(
        request_dashboard_and_health()
    )

    assert dashboard_response.status_code == 200
    assert health_response.status_code == 200
    assert health_elapsed < 0.5
