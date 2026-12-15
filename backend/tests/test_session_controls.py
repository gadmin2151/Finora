import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import api
from app import models as m
from app.db import SessionLocal, engine
from app.main import app
from app.push_models import PushDevice
from app.push_service import register_device
from app.request_limits import MAX_AUTH_REQUEST_BYTES

SESSIONS = "/api/auth/sessions"
REVOKE = f"{SESSIONS}/revoke-others"


@pytest.fixture
def other_device(owner):
    with TestClient(app) as second:
        login = second.post(
            "/api/auth/login",
            headers={"X-Finora-Client": "web"},
            json={"username": owner["username"], "password": owner["password"]},
        )
        assert login.status_code == 200
        second.headers["X-CSRF-Token"] = login.json()["csrf"]
        yield second


def test_revoke_only_own_other_active_sessions(client, owner, other_device):
    with SessionLocal() as db:
        stranger = m.User(username="another-person", name="Test", password_hash="disabled")
        db.add(stranger)
        db.flush()
        for user_id, days in [(stranger.id, 1), (owner["id"], -1)]:
            db.add(
                m.Session(
                    user_id=user_id,
                    token_hash=str(uuid4()),
                    csrf=str(uuid4()),
                    expires_at=m.now() + timedelta(days=days),
                    device="unrelated",
                )
            )
        db.commit()
        foreign_id = db.scalar(select(m.Session.id).where(m.Session.user_id == stranger.id))

    current, other = client.get(SESSIONS).json()
    assert current["current"] and not other["current"]
    assert set(current) == {"id", "current", "device", "created_at", "expires_at"}
    assert current["expires_at"] > current["created_at"]
    assert other_device.get(SESSIONS).json()[0]["id"] == other["id"]
    assert client.delete(f"{SESSIONS}/{foreign_id}").status_code == 404
    assert client.post(REVOKE, headers={"X-CSRF-Token": "wrong"}).status_code == 403
    assert client.post(REVOKE, headers={b"X-CSRF-Token": b"\xff"}).status_code == 403
    assert client.post(REVOKE).json() == {"ok": True, "revoked": 1}
    assert client.post(REVOKE).json() == {"ok": True, "revoked": 0}
    assert client.get(SESSIONS).json() == [current]
    assert other_device.get("/api/auth/me").status_code == 401
    with SessionLocal() as db:
        assert db.get(m.Session, foreign_id)
        audit = db.scalars(select(m.UserAudit)).one()
        assert audit.actor_id == audit.user_id == owner["id"]
        assert audit.action == "profile.sessions_revoked" and audit.details == {"count": 1}


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="PostgreSQL session FK cascade")
def test_push_registration_follows_revoked_session(client, owner, other_device):
    with SessionLocal() as db:
        devices = [
            register_device(
                db,
                user_id=owner["id"],
                session_id=row["id"],
                organization_id=client.headers["X-Organization-ID"],
                installation_id=str(uuid4()),
                provider="mock",
                token=str(uuid4()),
                enabled=True,
                now=m.now() - timedelta(seconds=offset),
            )
            for row, offset in zip(client.get(SESSIONS).json(), [30, 0], strict=True)
        ]
        db.commit()
    assert client.post(REVOKE).json()["revoked"] == 1
    with SessionLocal() as db:
        assert db.get(PushDevice, devices[0].id)
        assert db.get(PushDevice, devices[1].id) is None


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="Requires concurrent transactions")
def test_already_revoked_caller_cannot_end_remaining_session(client, other_device, monkeypatch):
    stale_id = other_device.get(SESSIONS).json()[0]["id"]
    lock = api.lock_session_owner
    entered, release = Event(), Event()

    def wait_before_lock(db, session):
        if session.id == stale_id:
            entered.set()
            assert release.wait(5)
        return lock(db, session)

    monkeypatch.setattr(api, "lock_session_owner", wait_before_lock)
    with ThreadPoolExecutor(max_workers=1) as pool:
        stale = pool.submit(other_device.post, REVOKE)
        try:
            assert entered.wait(5)
            assert client.delete(f"{SESSIONS}/{stale_id}").status_code == 200
        finally:
            release.set()
        assert stale.result(timeout=5).status_code == 401
    assert client.get("/api/auth/me").status_code == 200


@pytest.mark.parametrize("stream", [True, False])
def test_login_bytes_limited_before_parsing(client, stream):
    body = b" " * MAX_AUTH_REQUEST_BYTES
    response = client.post(
        "/api/auth/login",
        content=iter([body, b"{}"]) if stream else body + b"{}",
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413
    assert response.headers["cache-control"] == "no-store"


def test_guard_headers_and_private_logs(client, monkeypatch, caplog):
    rejected = client.post(REVOKE, headers={"Origin": "https://foreign.invalid"})
    assert rejected.status_code == 403

    def fail(*args):
        raise ValueError("private-test-marker")

    monkeypatch.setattr(api, "identity", fail)
    failure = client.get("/api/auth/me?private-test-marker")
    assert failure.status_code == 500
    assert failure.json()["request_id"] == failure.headers["x-request-id"]
    for result in (failure, rejected):
        assert result.headers["referrer-policy"] == "no-referrer"
        assert result.headers["x-frame-options"] == "DENY"
        assert result.headers["cache-control"] == "no-store"
        assert "object-src 'none'" in result.headers["content-security-policy"]
        assert "private-test-marker" not in result.text
    assert "private-test-marker" not in caplog.text
    for name in ("httpx", "httpcore", "uvicorn.access"):
        assert not logging.getLogger(name).isEnabledFor(logging.INFO)
    assert engine.hide_parameters
