import { parseServerTimestamp } from "./serverTime.ts";

export function debtRecordTime(raw: string, locale: string) {
  const value = parseServerTimestamp(raw);
  if (!value) return null;
  const timeZone = "Europe/Chisinau";
  return {
    iso: value.toISOString(),
    date: new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(value),
    label: new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
      hour12: false,
    }).format(value),
  };
}
