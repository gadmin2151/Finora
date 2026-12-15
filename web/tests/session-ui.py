"""Exercise account sessions with the built web app, real API and a disposable SQLite DB."""

import logging
import os
import secrets
import socket
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn
from fastapi.staticfiles import StaticFiles
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "web" / "dist"


def run_browser(origin, password):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        )
        ctx = browser.new_context(locale="en-US")
        page = ctx.new_page()

        def sign_in(name):
            page.locator('input[autocomplete="username"]').fill(name)
            page.locator('input[autocomplete="current-password"]').fill(password)
            page.get_by_role("button", name="Sign in to Finora").click()
            expect(page.locator(".organization-card")).to_have_count(1)

        def login_device(agent):
            device = browser.new_context(
                base_url=origin, user_agent=agent, locale="en-US"
            )
            response = device.request.post(
                "/api/auth/login",
                data={"username": "demoowner", "password": password},
                headers={"X-Finora-Client": "web"},
            )
            assert response.ok, response.status
            return device

        def open_draft(tab):
            tab.get_by_role("button", name="Add receipt", exact=True).last.click()
            tab.get_by_role("button", name="Manual", exact=True).click()
            return tab.get_by_label("Merchant", exact=True)

        # Three sessions on the same account, plus two tabs sharing the current cookie.
        phone = login_device("Finora-Android/1.0")
        # Exercise the storage-event fallback as well as the main browser's broadcast channel.
        phone.add_init_script(
            "Object.defineProperty(window, 'BroadcastChannel', {value: undefined})"
        )
        phone_tabs = [phone.new_page(), phone.new_page()]
        for tab in phone_tabs:
            tab.goto(origin + "/#settings")
            expect(tab.locator(".organization-card")).to_have_count(1)
        desktop = login_device("Mozilla/5.0 (Windows NT 10.0) Firefox/132.0")
        page.goto(origin + "/#settings")
        sign_in("demoowner")
        page.locator(".organization-card").click()
        sessions = page.locator(".session-panel")
        rows = sessions.locator(".session-row")
        expect(rows).to_have_count(3)
        expect(rows.first).to_contain_text("This device")
        expect(rows.first).to_contain_text("Signed in:")
        expect(rows.first).to_contain_text("Expires:")
        expect(rows.first.get_by_role("button")).to_have_count(0)

        page.set_viewport_size({"width": 360, "height": 800})
        language = page.locator(".language-settings select")
        language.select_option("ru")
        expect(rows.first).to_contain_text("Это устройство")
        expect(rows.first).to_contain_text("Истекает:")
        expect(
            sessions.get_by_role("button", name="Завершить все другие сеансы")
        ).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        language.select_option("en")
        mobile = rows.filter(has_text="Finora · Android")
        mobile.get_by_role("button").click()
        dialog = page.get_by_role("dialog")
        expect(dialog).to_contain_text("Finora · Android")
        dialog.get_by_role("button", name="Cancel", exact=True).click()
        assert phone.request.get("/api/auth/me").ok
        mobile.get_by_role("button").click()
        dialog.get_by_role("button", name="End session", exact=True).click()
        expect(rows).to_have_count(2)
        phone_tabs[0].locator(".organization-card").click()
        for tab in phone_tabs:
            expect(tab.get_by_role("button", name="Sign in to Finora")).to_be_visible()
        assert phone.request.get("/api/auth/me").status == 401
        assert desktop.request.get("/api/auth/me").ok

        sessions.get_by_role("button", name="End all other sessions").click()
        dialog.get_by_role("button", name="Cancel", exact=True).click()
        expect(rows).to_have_count(2)
        sessions.get_by_role("button", name="End all other sessions").click()
        dialog.get_by_role("button", name="End session", exact=True).click()
        expect(rows).to_have_count(1)
        assert desktop.request.get("/api/auth/me").status == 401
        assert ctx.request.get(origin + "/api/auth/me").ok
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1440, "height": 900})

        other = ctx.new_page()
        other.goto(origin + "/#receipts")
        other.locator(".organization-card").click()
        open_draft(other).fill("Recoverable draft fixture")
        expect(other.get_by_role("dialog")).to_be_visible()
        page.get_by_role("button", name="Sign out", exact=True).click()
        expect(page.get_by_role("button", name="Sign in to Finora")).to_be_visible()
        expect(other.get_by_role("button", name="Sign in to Finora")).to_be_visible()
        expect(other.get_by_role("dialog")).to_have_count(0)

        # Member access and account isolation, even on the tab that held the draft.
        sign_in("demomember")
        page.locator(".organization-card").click()
        expect(rows).to_have_count(1)
        expect(sessions.locator(".session-row").first).to_contain_text("This device")
        expect(other.locator(".organization-card")).to_contain_text("Member space")
        page.get_by_role("button", name="Sign out", exact=True).click()
        expect(other.get_by_role("button", name="Sign in to Finora")).to_be_visible()
        sign_in("demoowner")
        other.locator(".organization-card").click()
        expect(open_draft(other)).to_have_value("Recoverable draft fixture")
        browser.close()


def main():
    if not (DIST / "index.html").is_file():
        raise SystemExit("Build the web app before running the browser test.")
    with (
        tempfile.TemporaryDirectory(prefix="finora-session-ui-") as temp,
        socket.socket() as sock,
    ):
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        db_url = f"sqlite:///{temp}/sessions_test.db"
        os.environ.update(
            DATABASE_URL=db_url,
            APP_URL=origin,
            SECRET_KEY=secrets.token_urlsafe(48),
            DATA_DIR=f"{temp}/data",
            COOKIE_SECURE="false",
            TESTING="true",
            PUSH_ENABLED="false",
            PUSH_WORKER_ENABLED="false",
        )
        sys.path.insert(0, str(ROOT / "backend"))
        from app import models as m
        from app.db import Base, SessionLocal, engine
        from app.finance import seed_user
        from app.main import app
        from app.security import hasher

        assert str(engine.url) == db_url
        Base.metadata.create_all(engine)
        password = secrets.token_urlsafe(24)
        with SessionLocal() as db:
            for name, role, space in [
                ("demoowner", "admin", "Owner space"),
                ("demomember", "user", "Member space"),
            ]:
                user = m.User(
                    username=name, name=name, password_hash=hasher.hash(password)
                )
                db.add(user)
                seed_user(db, user)
                db.get(m.Organization, user.id).name = space
                db.query(m.Membership).filter_by(user_id=user.id).one().role = role
            db.commit()
        app.mount("/", StaticFiles(directory=DIST, html=True))
        logging.getLogger("finora").setLevel(logging.WARNING)
        server = uvicorn.Server(
            uvicorn.Config(app, access_log=False, log_level="warning")
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.05)
            assert server.started
            run_browser(origin, password)
            print(
                "Session management, member access, responsive layout, cross-tab logout/login and draft recovery passed."
            )
        finally:
            server.should_exit = True
            thread.join(5)
            engine.dispose()


if __name__ == "__main__":
    main()
