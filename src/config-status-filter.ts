export function matchesConfigStatus(item: { active?: boolean }, filter: string) {
  if (filter === "all") return true;
  return filter === "active" ? item.active !== false : item.active === false;
}
