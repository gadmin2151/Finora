from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import select

from app import models as m
from app.db import SessionLocal


def purchase(account, categories):
    return {
        "merchant": "Market",
        "purchased_on": "2025-02-01",
        "account_id": account["id"],
        "currency": "MDL",
        "total": "6.67",
        "items": [
            {
                "name": name,
                "quantity": "1",
                "unit_price": price,
                "total": price,
                "category_id": cat["id"],
            }
            for name, price, cat in zip(
                ("Oil", "Bread"), ("6.00", "4.01"), categories, strict=False
            )
        ],
    }


@pytest.mark.parametrize(("kind", "value"), [("amount", "3.34"), ("percent", "33.33")])
def test_discount_is_posted_once_and_category_totals_match_purchases(
    client, accounts, categories, kind, value
):
    body = {
        **purchase(accounts[0], categories),
        "discount_type": kind,
        "discount_value": value,
        "request_key": str(uuid4()),
    }
    endpoint = "/api/receipts/manual"
    response = client.post(endpoint, json=body)
    assert response.status_code == 200, response.text
    receipt = response.json()["receipt"]
    assert receipt["discount_type"] == kind and Decimal(receipt["discount_value"]) == Decimal(value)
    assert (receipt["subtotal_minor"], receipt["discount_minor"], receipt["total_minor"]) == (
        1001,
        334,
        667,
    )
    items = {line["name"]: line for line in receipt["items"]}
    assert (items["Oil"]["gross_total_minor"], items["Oil"]["total_minor"]) == (600, 400)
    assert (items["Bread"]["gross_total_minor"], items["Bread"]["total_minor"]) == (401, 267)
    assert client.post(endpoint, json=body).json()["duplicate"]
    assert client.post(endpoint, json={**body, "discount_value": "4.00"}).status_code == 409
    assert client.get("/api/transactions").json()["total"] == 1
    dashboard = client.get("/api/dashboard?month=2025-02").json()
    assert dashboard["expense_minor"] == 667
    for index, expected in enumerate((400, 267)):
        cat = categories[index]["id"]
        assert (
            next(row for row in dashboard["categories"] if row["id"] == cat)["spent_minor"]
            == expected
        )
        assert client.get("/api/purchases", params={"category_id": cat}).json()["totals"] == [
            {"currency": "MDL", "total_minor": expected}
        ]
    corrected = client.delete(
        f"/api/receipts/{receipt['id']}/items/{items['Oil']['id']}?version={receipt['version']}"
    )
    assert corrected.status_code == 200, corrected.text
    result = corrected.json()
    assert (result["subtotal_minor"], result["discount_minor"], result["total_minor"]) == (
        401,
        134,
        267,
    )
    assert result["discount_value"] == ("1.34" if kind == "amount" else value)
    assert client.get("/api/accounts").json()[0]["balance_minor"] == -267


@pytest.mark.parametrize(
    ("kind", "value", "total"),
    [
        ("amount", "-1", "6.67"),
        ("amount", "10.01", "0.01"),
        ("percent", "100.01", "0.01"),
        ("percent", "0.01", "10.01"),
        ("amount", "1.225", "8.78"),
        (None, "1.00", "9.01"),
        ("amount", "1.00", "10.01"),
        ("percent", "33.33", "6.68"),
    ],
)
def test_invalid_discount_leaves_no_receipt_or_posting(
    client, accounts, categories, kind, value, total
):
    body = {
        **purchase(accounts[0], categories),
        "discount_type": kind,
        "discount_value": value,
        "total": total,
        "request_key": str(uuid4()),
    }
    assert client.post("/api/receipts/manual", json=body).status_code == 422
    assert client.get("/api/transactions").json()["total"] == 0
    assert client.get("/api/receipts").json()["total"] == 0


def test_review_link_and_accept_retry_use_original_item_amounts(
    client, owner, accounts, categories
):
    body = {
        **purchase(accounts[0], categories),
        "discount_type": "percent",
        "discount_value": "50",
        "total": "5.00",
    }
    # 10.01 * 50% rounds the discount up to 5.01; 5.00 is paid.
    tx = client.post(
        "/api/transactions",
        json={
            "kind": "expense",
            "account_id": body["account_id"],
            "occurred_on": body["purchased_on"],
            "amount": body["total"],
            "idempotency_key": uuid4().hex,
        },
    )
    assert tx.status_code == 200, tx.text
    with SessionLocal() as db:
        row = m.Receipt(
            organization_id=owner["id"],
            created_by=owner["id"],
            source="photo",
            source_key="test",
            status="review",
        )
        db.add(row)
        db.commit()
        rid, version = row.id, row.version
    confirm = {**body, "version": version, "transaction_id": tx.json()["id"]}
    endpoint = f"/api/receipts/{rid}/confirm"
    for _ in range(2):
        result = client.post(endpoint, json=confirm)
        assert result.status_code == 200, result.text
        assert result.json()["discount_minor"] == 501
    assert (
        client.post(
            endpoint, json={**confirm, "discount_type": "amount", "discount_value": "5.01"}
        ).status_code
        == 409
    )
    accepted = client.post(
        f"/api/receipts/{rid}/accept", json={"account_id": body["account_id"], "version": version}
    )
    assert accepted.status_code == 200, accepted.text
    assert client.get("/api/transactions").json()["total"] == 1
    with SessionLocal() as db:
        assert db.scalar(select(m.Posting.amount_minor)) == -500
        assert sum(db.scalars(select(m.Allocation.amount_minor))) == 500


def test_legacy_phone_review_of_verified_discount_keeps_its_gross_and_net(
    client, owner, accounts, categories
):
    body = purchase(accounts[0], categories)
    with SessionLocal() as db:
        row = m.Receipt(
            organization_id=owner["id"],
            created_by=owner["id"],
            source="photo",
            source_key="verified",
            status="review",
            total_minor=667,
            discount_type="amount",
            discount_value=Decimal("3.34"),
        )
        db.add(row)
        db.flush()
        for line, gross, paid in zip(body["items"], (600, 401), (400, 267), strict=True):
            db.add(
                m.ReceiptItem(
                    receipt_id=row.id,
                    name=line["name"],
                    normalized_name=line["name"].lower(),
                    unit="шт",
                    quantity=Decimal(1),
                    unit_price_minor=gross,
                    gross_total_minor=gross,
                    total_minor=paid,
                    category_id=line["category_id"],
                )
            )
            line["total"] = str(Decimal(paid) / 100)
        db.commit()
        rid = row.id
    body["version"] = 1
    for _ in range(2):
        result = client.post(f"/api/receipts/{rid}/review", json=body)
        assert result.status_code == 200, result.text
        assert result.json()["discount_minor"] == 334
        assert result.json()["subtotal_minor"] == 1001
    assert client.get("/api/accounts").json()[0]["balance_minor"] == -667


@pytest.mark.parametrize("edited", [False, True])
def test_historical_verified_discount_matches_only_complete_unchanged_basket(
    client, accounts, categories, edited
):
    body = {
        **purchase(accounts[0], categories),
        "discount_type": "amount",
        "discount_value": "3.34",
        "request_key": str(uuid4()),
    }
    posted = client.post("/api/receipts/manual", json=body).json()["receipt"]
    key = posted["id"]
    with SessionLocal() as db:
        row = db.get(m.Receipt, key)
        items = sorted(
            db.scalars(select(m.ReceiptItem).where(m.ReceiptItem.receipt_id == key)),
            key=lambda item: item.name,
        )
        evidence = {
            "readable": True,
            "label": "REDUCERE",
            "currency": "MDL",
            "total": "6.67",
            "discount": "3.34",
            "line_totals": [i.total_minor for i in items],
            "original_line_totals": [i.gross_total_minor for i in items],
        }
        extraction = [
            {
                "name": i.name,
                "quantity": "1",
                "unit": "buc",
                "unit_price": str(Decimal(i.unit_price_minor) / 100),
                "total": str(Decimal(i.total_minor) / 100),
            }
            for i in items
        ]
        row.original = {"discount_verification": evidence, "extraction": {"items": extraction}}
        row.discount_type = row.discount_value = None
        for i in items:
            i.gross_total_minor = None
            i.created_at = row.created_at
        if edited:
            items[0].name = "Replacement"
        db.commit()

    details = client.get(f"/api/receipts/{key}").json()
    assert client.get("/api/receipts").json()["items"][0] == details
    assert details["discount_minor"] == (0 if edited else 334)
    assert details["discount_type"] == (None if edited else "amount")
    assert details["subtotal_minor"] == (667 if edited else 1001)
    assert details["total_minor"] == 667
    with SessionLocal() as db:
        assert db.get(m.Receipt, key).discount_value is None
        assert all(item.gross_total_minor is None for item in db.scalars(select(m.ReceiptItem)))
    if not edited:
        accepted = client.post(
            f"/api/receipts/{key}/accept",
            json={"account_id": body["account_id"], "version": posted["version"]},
        )
        assert accepted.status_code == 200, accepted.text
        oil = next(item for item in details["items"] if item["name"] == "Oil")
        corrected = client.delete(
            f"/api/receipts/{key}/items/{oil['id']}?version={posted['version']}"
        ).json()
        assert (corrected["discount_value"], corrected["total_minor"]) == ("1.34", 267)


def test_confirming_reordered_ocr_items_preserves_tied_rounding_cent(
    client, accounts, categories, owner
):
    body = purchase(accounts[0], categories)
    with SessionLocal() as db:
        row = m.Receipt(
            organization_id=owner["id"],
            created_by=owner["id"],
            source="photo",
            source_key="rounding",
            status="review",
            total_minor=3,
            discount_type="amount",
            discount_value=Decimal("0.01"),
        )
        db.add(row)
        db.flush()
        for index, line in enumerate(body["items"]):
            line["unit_price"] = line["total"] = "0.02"
            db.add(
                m.ReceiptItem(
                    receipt_id=row.id,
                    name=line["name"],
                    normalized_name=line["name"].lower(),
                    unit="шт",
                    quantity=Decimal(1),
                    unit_price_minor=2,
                    gross_total_minor=2,
                    total_minor=2 - index,
                    category_id=line["category_id"],
                )
            )
        db.commit()
        key = row.id
    body.update(discount_type="amount", discount_value="0.01", total="0.03", version=1)
    body["items"].reverse()
    posted = client.post(f"/api/receipts/{key}/review", json=body)
    assert posted.status_code == 200, posted.text
    assert {item["name"]: item["total_minor"] for item in posted.json()["items"]} == {
        "Oil": 2,
        "Bread": 1,
    }


def test_category_refresh_preserves_valid_fx_tie_from_original_checkout_order(
    client, accounts, categories
):
    with SessionLocal() as db:
        db.get(m.Account, accounts[0]["id"]).currency = "EUR"
        db.commit()
    body = {
        **purchase(accounts[0], categories),
        "currency": "EUR",
        "fx_rate": "1.5",
        "total": "0.02",
        "request_key": str(uuid4()),
    }
    for index, line in enumerate(body["items"]):
        line.update(total="0.01", unit_price="0.01", name=f"X-{index}")
    receipt = client.post("/api/receipts/manual", json=body).json()["receipt"]
    with SessionLocal() as db:
        items = sorted(db.scalars(select(m.ReceiptItem)), key=lambda i: i.name)
        # Legacy databases can display items in a different order than the original input.
        items[0].created_at, items[1].created_at = items[1].created_at, items[0].created_at
        before = {a.category_id: a.base_minor for a in db.scalars(select(m.Allocation))}
        db.commit()
    refresh = client.post("/api/categories/refresh", json={})
    assert refresh.status_code == 200, refresh.text
    assert refresh.json()["receipts_updated"] == 0
    assert client.get(f"/api/receipts/{receipt['id']}").json()["version"] == receipt["version"]
    with SessionLocal() as db:
        assert {a.category_id: a.base_minor for a in db.scalars(select(m.Allocation))} == before
