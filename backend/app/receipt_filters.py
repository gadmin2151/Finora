from sqlalchemy import select

from . import models as m


def has_item_in_category(category_id: str):
    """Match a receipt once, even if several of its items share a category."""
    item = m.ReceiptItem
    return (
        select(item.id)
        .where(
            item.receipt_id == m.Receipt.id,
            item.category_id.is_(None)
            if category_id == "uncategorized"
            else item.category_id == category_id,
        )
        .exists()
    )
