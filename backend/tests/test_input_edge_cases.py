"""Regressions for invalid or unusual input found on 2026-12-28.

- Email case: phones capitalize the first letter, which used to fail login
  or create a second account.
- NaN / Infinity in a Set used to crash the 422 handler (500).
- An id beyond SQLite's INTEGER range in the URL used to return 500.
- A workout name made only of spaces was saved.
"""

import uuid

from app.auth.models import User
from app.core.security import hash_password
from tests.helpers import PASSWORD, bench_id, err, ok, register_login


def _email() -> str:
    return f"case-{uuid.uuid4().hex[:10]}@gmail.com"


def test_login_ignores_email_case(client):
    email = _email()
    register_login(client, email)
    resp = client.post(
        "/api/auth/login", json={"email": email.capitalize(), "password": PASSWORD}
    )
    assert ok(resp)["access_token"]


def test_register_stores_lowercase_and_rejects_case_duplicate(client):
    email = _email()
    created = ok(
        client.post(
            "/api/auth/register", json={"email": email.upper(), "password": PASSWORD}
        ),
        201,
    )
    assert created["email"] == email
    dup = client.post("/api/auth/register", json={"email": email, "password": PASSWORD})
    err(dup, 409)


def test_legacy_mixed_case_account_can_still_log_in(client, db):
    email = f"Legacy-{uuid.uuid4().hex[:8]}@gmail.com"
    db.add(User(email=email, hashed_password=hash_password(PASSWORD)))
    db.commit()
    resp = client.post(
        "/api/auth/login", json={"email": email.lower(), "password": PASSWORD}
    )
    assert ok(resp)["access_token"]


def test_nan_and_infinity_in_set_are_422_not_500(client, user_a):
    ex = bench_id(client, user_a["headers"])
    for bad in ("NaN", "Infinity", "-Infinity"):
        body = (
            '{"name":"a","exercises":[{"exercise_id":%d,"sets":[{"reps":5,"weight_kg":%s}]}]}'
            % (ex, bad)
        )
        resp = client.post(
            "/api/workouts",
            content=body,
            headers={**user_a["headers"], "Content-Type": "application/json"},
        )
        err(resp, 422)


def test_huge_id_in_url_is_422_not_500(client, user_a):
    resp = client.get("/api/workouts/99999999999999999999", headers=user_a["headers"])
    err(resp, 422)


def test_blank_workout_name_is_rejected_and_names_are_trimmed(client, user_a):
    h = user_a["headers"]
    err(client.post("/api/workouts", json={"name": "   "}, headers=h), 422)
    created = ok(client.post("/api/workouts", json={"name": "  Push  "}, headers=h), 201)
    assert created["name"] == "Push"
    err(
        client.patch(f"/api/workouts/{created['id']}", json={"name": " "}, headers=h),
        422,
    )


def test_two_accounts_differing_only_by_case_stay_both_reachable(client, db):
    """Before case was ignored, a phone could create both: neither may be locked out."""
    lower = _email()
    upper = lower.capitalize()
    db.add(User(email=lower, hashed_password=hash_password(PASSWORD)))
    db.commit()
    db.add(User(email=upper, hashed_password=hash_password("another-pass-1")))
    db.commit()

    def login(email, password):
        return client.post("/api/auth/login", json={"email": email, "password": password})

    def who(resp):
        token = ok(resp)["access_token"]
        return ok(client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}))["email"]

    assert who(login(lower, PASSWORD)) == lower
    assert who(login(upper, "another-pass-1")) == upper
    # Typed with other capitals, the password tells which one it is.
    assert who(login(lower.upper(), "another-pass-1")) == upper
    err(login(upper, "wrong-password"), 401)


def test_half_surrogate_is_refused_not_a_server_error(client, user_a):
    """A lone "\\ud800" is valid JSON but not text: it can be neither stored nor sent back."""
    h = {**user_a["headers"], "Content-Type": "application/json"}
    for path, body in [
        ("/api/workouts", r'{"name": "\ud800"}'),
        ("/api/exercises", r'{"name": "x\ud800", "primary_tracking_type": "reps"}'),
        ("/api/auth/login", r'{"email": "a@b.it", "password": "\ud800"}'),
    ]:
        err(client.post(path, content=body, headers=h), 422)


def test_null_character_in_a_password_is_refused_not_a_server_error(client, user_a):
    bad = "pass\0word12"
    err(client.post("/api/auth/register", json={"email": _email(), "password": bad}), 422)
    err(client.post("/api/auth/login", json={"email": user_a["email"], "password": bad}), 422)


def test_impossible_dates_and_times_are_refused_not_a_server_error(client, user_a):
    """A 500 on the sync would make a phone send the same workout forever."""
    h = user_a["headers"]

    def sync(**change):
        body = {
            "operation_id": str(uuid.uuid4()),
            "started_at": "2027-01-01T08:00:00Z",
            "workout": {"name": "Push", "date": "2027-01-01"},
        }
        return client.post("/api/workouts/sync", headers=h, json={**body, **change})

    ok(sync())
    err(client.post("/api/workouts", headers=h, json={"name": "Push", "date": "0000-01-01"}), 422)
    err(sync(workout={"name": "Push", "date": "0000-01-01"}), 422)
    err(sync(started_at="0000-01-01T00:00:00Z"), 422)
    err(sync(started_at="0001-01-01T00:00:00+14:00"), 422)
    err(sync(started_at="9999-12-31T23:59:59-12:00"), 422)
    created = ok(client.post("/api/workouts", headers=h, json={"name": "Push"}), 201)
    err(client.patch(f"/api/workouts/{created['id']}", headers=h, json={"date": "0000-01-01"}), 422)
