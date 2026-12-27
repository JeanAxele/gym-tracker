"""Access tokens: compatibility with already issued tokens, and rejections."""

import base64
import hashlib
import hmac
import json
import time

import pytest

from app.core.config import get_settings
from app.core.exceptions import AuthError
from app.core.security import create_access_token, decode_token
from tests.helpers import err, ok

# Signed by python-jose 3.3.0, the library used before PyJWT.
LEGACY_SECRET = "regression-test-secret-0123456789abcdef"
LEGACY_TOKEN = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"
    ".eyJzdWIiOiI0MiIsImV4cCI6NDEwMjQ0NDgwMH0"
    ".UcEyBShaLwAqBQwVuf9WoytjxdNITQHF5SqPQ5mDZ_w"
)


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _sign(payload: dict, *, secret: str | None = None, alg: str = "HS256") -> str:
    """Build a token without the JWT library under test."""
    secret = get_settings().jwt_secret if secret is None else secret
    head = _b64(json.dumps({"alg": alg, "typ": "JWT"}).encode())
    body = f"{head}.{_b64(json.dumps(payload).encode())}"
    if alg == "none":
        return f"{body}."
    digest = {"HS256": hashlib.sha256, "HS512": hashlib.sha512}[alg]
    return f"{body}.{_b64(hmac.new(secret.encode(), body.encode(), digest).digest())}"


def test_token_issued_by_python_jose_is_still_valid(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret", LEGACY_SECRET)
    assert decode_token(LEGACY_TOKEN) == {"sub": "42", "exp": 4102444800}


def test_short_secret_still_works(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret", "short")
    assert decode_token(create_access_token(7))["sub"] == "7"


def test_login_token_opens_protected_route(client, user_a):
    ok(client.get("/api/auth/me", headers=user_a["headers"]))


def test_bad_tokens_get_401(client, user_a):
    token = user_a["headers"]["Authorization"].removeprefix("Bearer ")
    sub = decode_token(token)["sub"]
    future = int(time.time()) + 600
    good = {"sub": sub, "exp": future}
    ok(client.get("/api/auth/me", headers={"Authorization": f"Bearer {_sign(good)}"}))

    bad = {
        "expired": _sign({"sub": sub, "exp": 1}),
        "wrong secret": _sign(good, secret="x" * 40),
        "alg none": _sign(good, alg="none"),
        "other alg": _sign(good, alg="HS512"),
        "no sub": _sign({"exp": future}),
        "numeric sub": _sign({"sub": int(sub), "exp": future}),
        "non-numeric sub": _sign({"sub": "abc", "exp": future}),
        "malformed": "not-a-token",
        "tampered": token.split(".")[0] + "." + _sign({"sub": "1", "exp": future}).split(".")[1] + "." + token.split(".")[2],
    }
    for name, value in bad.items():
        resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {value}"})
        assert resp.status_code == 401, name
        err(resp, 401)


def test_expired_token_raises_auth_error():
    with pytest.raises(AuthError):
        decode_token(create_access_token(1, expires_minutes=-1))
