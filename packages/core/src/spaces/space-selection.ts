/** Keeps a chosen space valid when the list arrives or the saved id no longer exists. */
export function chooseSpaceId(
  current: string | null | undefined,
  spaces: readonly { id: string }[],
  preferred?: string | null,
): string {
  if (current && spaces.some((space) => space.id === current)) return current;
  if (preferred && spaces.some((space) => space.id === preferred)) return preferred;
  return spaces[0]?.id ?? "";
}

/** Bind a request to the selected Space and, for long-lived clients, the signed-in account. */
export function spaceRequestHeaders(
  headers: Headers,
  spaceId?: string | null,
  expectedUserId?: string,
) {
  if (expectedUserId !== undefined) headers.set("x-rakazo-expected-user-id", expectedUserId);
  if (spaceId) headers.set("x-rakazo-space-id", spaceId);
  else headers.delete("x-rakazo-space-id");
  return headers;
}

/**
 * The `shown` rows over their saved records, to paint a Space visited before without bringing
 * back what changed since. A row added since has no record until the load answers.
 */
export function relist<T extends { id: string }>(
  saved: readonly T[],
  shown: readonly (Partial<T> & { id: string })[],
): T[] {
  const records = new Map(saved.map((record) => [record.id, record]));
  return shown.flatMap((row) => {
    const record = records.get(row.id);
    return record ? [{ ...record, ...row }] : [];
  });
}
