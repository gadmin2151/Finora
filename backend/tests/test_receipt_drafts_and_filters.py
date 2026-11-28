import asyncio
from uuid import uuid4

import pytest
from sqlalchemy import select

from app import models as m
from app.db import SessionLocal
from app.receipts import process_receipt


def draft(db, org, author, status, **fields):
    receipt = m.Receipt(
        organization_id=org,
        created_by=author,
        source="photo",
        source_key=uuid4().hex,
        status=status,
        **fields,
    )
    db.add(receipt)
    db.flush()
    return receipt.id


@pytest.mark.parametrize("status", ["queued", "processing", "review"])
def test_member_can_discard_own_draft_only(client, owner, status):
    org = owner["id"]
    with SessionLocal() as db:
        own = draft(db, org, org, status)
        other = draft(db, org, None, status)
        posted = draft(db, org, org, "posted")
        db.scalar(select(m.Membership).where(m.Membership.user_id == org)).role = "user"
        db.commit()
    assert client.delete(f"/api/receipts/{other}/draft?version=1").status_code == 403
    assert client.delete(f"/api/receipts/{own}/draft?version=2").status_code == 409
    assert client.delete(f"/api/receipts/{posted}/draft?version=1").status_code == 409
    assert client.delete(f"/api/receipts/{own}/draft?version=1").status_code == 200
    asyncio.run(process_receipt(own))
    assert client.get(f"/api/receipts/{own}").status_code == 404
    assert client.get(f"/api/receipts/{other}").status_code == 200
    with SessionLocal() as db:
        assert db.get(m.Receipt, own).status == "deleted"
        assert db.scalar(select(m.Transaction.id)) is None


def test_receipt_category_filter_matches_any_line_before_pagination(client, owner, categories):
    org = owner["id"]
    car, food = (c["id"] for c in categories if c["name"] in {"Автомобиль", "Продукты"})
    with SessionLocal() as db:
        mixed = draft(db, org, org, "review", merchant="Market")
        for category in (car, car, food, None):
            db.add(
                m.ReceiptItem(
                    receipt_id=mixed,
                    category_id=category,
                    name="Item",
                    normalized_name="item",
                    total_minor=100,
                    unit_price_minor=100,
                )
            )
        for _ in range(31):
            draft(db, org, org, "review", merchant="Market")
        db.commit()
    for category in (car, food, "uncategorized"):
        matches = client.get(
            "/api/receipts", params={"category_id": category, "search": "Market", "created_by": org}
        ).json()
        assert matches["total"] == 1
        assert [r["id"] for r in matches["items"]] == [mixed]
        assert len(matches["items"][0]["items"]) == 4


def test_discard_while_recognition_is_running_cannot_post(client, owner, accounts, monkeypatch):
    from app.config import settings

    org = owner["id"]
    directory = settings().data_dir / "receipts" / org
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "synthetic.jpg").write_bytes(b"OCR fixture")
    with SessionLocal() as db:
        rid = draft(
            db, org, org, "queued", account_id=accounts[0]["id"], file_names=["synthetic.jpg"]
        )
        db.commit()

    def recognize(images):
        assert client.delete(f"/api/receipts/{rid}/draft?version=1").status_code == 200
        return "TEST MARKET\n20.09.2025\nLAPTE\n1 x 24.90 24.90\nTOTAL MDL 24.90"

    monkeypatch.setattr("app.receipts.local_ocr", recognize)
    asyncio.run(process_receipt(rid))
    with SessionLocal() as db:
        assert db.get(m.Receipt, rid).status == "deleted"
        assert db.scalar(select(m.Transaction.id)) is None
        assert db.scalar(select(m.ReceiptItem.id)) is None
