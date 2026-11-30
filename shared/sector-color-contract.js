const SECTOR_COLOR_PATTERN = /^#[0-9A-F]{6}$/;

// The identification color of a sector: six hexadecimal digits, kept in uppercase ("#1F7A5C"). Empty means the neutral default.
// Any other value, CSS included, is refused.
export function readSectorColor(value) {
  if (value === undefined || value === null || value === "") return { valid: true, color: null };
  const color = typeof value === "string" ? value.trim().toUpperCase() : "";
  return SECTOR_COLOR_PATTERN.test(color) ? { valid: true, color } : { valid: false, color: null };
}
