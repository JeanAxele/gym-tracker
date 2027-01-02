"""Training export: its own token, read-only, one user's training data only."""

from datetime import timedelta

import pytest

from app.core.utc import utc_now
from app.export.models import ExportToken
from tests.helpers import add_set, add_we, bench_id, empty_workout, err, ok, plank_id


def new_token(client, user) -> str:
    return ok(client.post("/api/export/token", headers=user["headers"]), 201)["token"]


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def export(client, token: str, **params) -> dict:
    return ok(client.get("/api/export/workouts", headers=bearer(token), params=params))


def workout_on(client, user, day: str, name: str) -> dict:
    return ok(
        client.post("/api/workouts", headers=user["headers"], json={"name": name, "date": day}), 201
    )


def test_exports_recorded_sets_without_account_details(client, user_a):
    headers = user_a["headers"]
    workout = empty_workout(client, headers, "Push")
    bench = add_we(client, headers, workout["id"], bench_id(client, headers))
    add_set(client, headers, bench["id"], {"reps": 8, "weight_kg": 62.5, "rpe": 8.5})
    add_set(client, headers, bench["id"], {"reps": 10, "weight_kg": 40, "set_type": "warmup"})
    plank = add_we(client, headers, workout["id"], plank_id(client, headers))
    add_set(client, headers, plank["id"], {"duration_seconds": 45})

    resp = client.get(
        "/api/export/workouts",
        headers=bearer(new_token(client, user_a)),
        params={"from": "2026-09-07", "to": "2026-09-07"},
    )
    data = ok(resp)
    assert resp.headers["cache-control"] == "no-store"
    assert user_a["email"] not in resp.text
    assert "user_id" not in resp.text

    (item,) = data["workouts"]
    assert (item["date"], item["name"], item["completed"]) == ("2026-09-07", "Push", False)
    assert item["duration_minutes"] is None
    first, second = item["exercises"]
    assert (first["name"], first["tracking_type"]) == ("Bench Press", "reps")
    assert first["sets"][0] == {
        "set_type": "working", "reps": 8, "weight_kg": 62.5, "duration_seconds": None,
        "distance_meters": None, "rpe": 8.5, "rir": None,
    }
    assert first["sets"][1]["set_type"] == "warmup"
    assert second["sets"][0]["duration_seconds"] == 45


def test_date_range_is_inclusive_and_sorted(client, user_a):
    for day in ("2026-09-10", "2026-09-07", "2026-09-06", "2026-09-11"):
        workout_on(client, user_a, day, day)
    data = export(client, new_token(client, user_a), **{"from": "2026-09-07", "to": "2026-09-10"})
    assert [w["name"] for w in data["workouts"]] == ["2026-09-07", "2026-09-10"]


def test_default_range_is_the_last_28_days(client, user_a):
    today = utc_now().date()
    workout_on(client, user_a, str(today - timedelta(days=27)), "in")
    workout_on(client, user_a, str(today - timedelta(days=28)), "out")
    assert [w["name"] for w in export(client, new_token(client, user_a))["workouts"]] == ["in"]


def test_only_the_owner_of_the_token_is_exported(client, user_a, user_b):
    empty_workout(client, user_a["headers"], "A")
    empty_workout(client, user_b["headers"], "B")
    data = export(client, new_token(client, user_b), **{"from": "2026-01-01"})
    assert [w["name"] for w in data["workouts"]] == ["B"]


@pytest.mark.parametrize("params", [{"from": "2026-09-08", "to": "2026-09-07"}, {"from": "ieri"}, {"from": "0000-01-01"}])
def test_bad_ranges_are_422(client, user_a, params):
    err(client.get("/api/export/workouts", headers=bearer(new_token(client, user_a)), params=params), 422)


def test_earliest_possible_day_does_not_crash(client, user_a):
    assert export(client, new_token(client, user_a), to="0001-01-01")["workouts"] == []


def test_export_needs_the_export_token(client, user_a):
    token = new_token(client, user_a)
    err(client.get("/api/export/workouts"), 401)
    err(client.get("/api/export/workouts", params={"token": token}), 401)  # never from the URL
    err(client.get("/api/export/workouts", headers=bearer("gte_wrong")), 401)
    err(client.get("/api/export/workouts", headers=user_a["headers"]), 401)  # nor the login token


def test_export_token_opens_nothing_else(client, user_a):
    workout = empty_workout(client, user_a["headers"])
    headers = bearer(new_token(client, user_a))
    for method, path in (
        ("get", "/api/auth/me"),
        ("get", "/api/workouts"),
        ("get", "/api/export/token"),
        ("post", "/api/export/token"),
        ("delete", "/api/export/token"),
        ("delete", f"/api/workouts/{workout['id']}"),
    ):
        err(getattr(client, method)(path, headers=headers), 401)
    assert client.post("/api/export/workouts", headers=headers).status_code == 405


def test_token_is_stored_hashed_and_can_be_replaced_and_revoked(client, user_a, db):
    headers = user_a["headers"]
    status = lambda: ok(client.get("/api/export/token", headers=headers))  # noqa: E731
    assert status() == {"active": False, "created_at": None}

    first = new_token(client, user_a)
    assert status()["active"] is True
    assert status()["created_at"].endswith("Z")
    assert first not in str(status())
    row = db.get(ExportToken, user_a["user_id"])
    assert len(row.token_hash) == 64 and first not in row.token_hash

    second = new_token(client, user_a)
    err(client.get("/api/export/workouts", headers=bearer(first)), 401)
    export(client, second)

    ok(client.delete("/api/export/token", headers=headers))
    ok(client.delete("/api/export/token", headers=headers))
    assert status()["active"] is False
    err(client.get("/api/export/workouts", headers=bearer(second)), 401)
