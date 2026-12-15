/** PostgreSQL preserves the UTC offset. Older SQLite records omit it. */
export function parseServerTimestamp(raw?: string | null) {
  if (
    !raw ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(
      raw,
    )
  )
    return null;
  const value = new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw : `${raw}Z`);
  return Number.isFinite(value.getTime()) ? value : null;
}
