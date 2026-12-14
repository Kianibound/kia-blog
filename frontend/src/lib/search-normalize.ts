/** Fold Arabic ي/ك and ZWNJ so Persian typing matches stored titles. */
export function normalizeSearchText(value: string): string {
  return value
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, " ")
    .trim()
    .toLowerCase();
}
