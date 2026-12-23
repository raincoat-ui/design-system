// What the budget check decides, kept apart from what it measures.

/** Room for ordinary changes above a size, when a budget is first set. */
const HEADROOM = 1.1;

/** The budget to start from for something of `bytes`: a tenth above it, in whole hundreds. */
export const suggested = (bytes) => Math.ceil((bytes * HEADROOM) / 100) * 100;

export const kilobytes = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;

/**
 * Compares sizes with budgets. Both are by name, in bytes.
 * @returns {{name: string, bytes?: number, budget?: number, problem?: string}[]} one row for each
 *   name in either. A row with a problem fails the check.
 */
export function compare(sizes, budgets) {
  const rows = [...sizes].map(([name, bytes]) => {
    const budget = budgets[name];
    if (budget === undefined) {
      return { name, bytes, problem: `has no budget. Its size suggests ${suggested(bytes)}` };
    }
    if (bytes > budget) {
      return { name, bytes, budget, problem: `is ${kilobytes(bytes - budget)} over its budget` };
    }
    return { name, bytes, budget };
  });
  // A budget for something that is gone would pass forever without checking anything.
  const measured = new Set([...sizes].map(([name]) => name));
  for (const [name, budget] of Object.entries(budgets)) {
    if (!measured.has(name)) {
      rows.push({ name, budget, problem: "has a budget, but nothing of that name was measured" });
    }
  }
  return rows;
}
