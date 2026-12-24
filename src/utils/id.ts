/** Generate a collision-resistant local identifier. */
export function genId(prefix = ''): string {
  const core = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  return prefix ? `${prefix}-${core}` : core;
}
