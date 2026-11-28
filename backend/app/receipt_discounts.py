"""Receipt-level discounts use receipt currency and preserve exact per-item amounts paid."""

from decimal import Decimal

from .finance import apportion_minor, fail, minor


def percentage_minor(subtotal: int, percent: Decimal) -> int:
    # Hundredths of a percent, rounding the discount half up to the nearest cent.
    return (subtotal * minor(percent) + 5000) // 10000


def discounted_lines(gross: list[int], kind: str | None, value: Decimal) -> list[int]:
    if kind is None:
        if value != 0:
            fail("Выберите тип скидки")
        return gross
    subtotal = sum(gross)
    if kind == "percent":
        if value > 100:
            fail("Скидка не может превышать 100%")
        discount = percentage_minor(subtotal, value)
    else:
        discount = minor(value)
    if not 0 < discount < subtotal:
        fail("Скидка и итог после скидки должны быть не меньше одной сотой")
    return apportion_minor(subtotal - discount, gross)
