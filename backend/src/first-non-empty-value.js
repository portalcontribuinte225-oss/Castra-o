export function firstNonEmptyValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}
