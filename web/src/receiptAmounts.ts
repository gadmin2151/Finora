import { moneyMinor, minorDecimal } from "./wallet";
import type { Receipt } from "./types";

export type ReceiptDiscountType = NonNullable<Receipt["discount_type"]> | "";

export function receiptDiscountMinor(
  subtotal: number,
  type: ReceiptDiscountType,
  value: string,
): number | null {
  if (!type) return 0;
  const units = moneyMinor(value);
  if (units === null || units <= 0 || (type === "percent" && units > 10_000))
    return null;
  const discount =
    type === "amount"
      ? units
      : Number((BigInt(subtotal) * BigInt(units) + 5000n) / 10_000n);
  return discount > 0 && discount < subtotal ? discount : null;
}

function quantityUnits(quantity: string): bigint | null {
  const text = quantity.trim().replace(",", ".");
  if (!/^\d{1,6}(?:\.\d{1,6})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const units = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
  return units > 0n && units <= 100_000_000_000n ? units : null;
}

/** Quantity has six decimal places; round a line once, in integer cents. */
export function receiptLineTotal(quantity: string, price: string): string {
  const units = quantityUnits(quantity);
  const cents = moneyMinor(price);
  if (units === null || cents === null || cents < 0) return "";
  const total = (units * BigInt(cents) + 500_000n) / 1_000_000n;
  return total <= 99_999_999_999n ? minorDecimal(Number(total)) : "";
}

export function receiptReviewTotals(
  total: string,
  items: ReadonlyArray<{
    name: string;
    quantity: string;
    unit_price: string;
    total: string;
  }>,
  discountType: ReceiptDiscountType = "",
  discountValue = "",
) {
  const receiptMinor = moneyMinor(total);
  const values = items.map((item) => moneyMinor(item.total));
  const invalidLineNumbers = items.flatMap((item, index) =>
    !item.name.trim() ||
    quantityUnits(item.quantity) === null ||
    moneyMinor(item.unit_price) === null ||
    moneyMinor(item.unit_price)! < 0 ||
    values[index] === null ||
    values[index]! < 0
      ? [index + 1]
      : [],
  );
  const itemsMinor =
    items.length && values.every((value) => value !== null && value >= 0)
      ? values.reduce<number>((sum, value) => sum + value!, 0)
      : null;
  const discountMinor =
    itemsMinor === null
      ? null
      : receiptDiscountMinor(itemsMinor, discountType, discountValue);
  const netMinor =
    itemsMinor !== null && discountMinor !== null
      ? itemsMinor - discountMinor
      : null;
  return {
    receiptMinor,
    itemsMinor,
    discountMinor,
    netMinor,
    invalidLineNumbers,
    differenceMinor:
      receiptMinor !== null && receiptMinor > 0 && netMinor !== null
        ? receiptMinor - netMinor
        : null,
  };
}
