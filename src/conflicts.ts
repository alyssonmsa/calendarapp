export interface Span {
  id: string;
  resourceId: string;
  start: Date;
  end: Date;
}

/** True when both spans use the same resource and their times overlap. Touching ends do not overlap. */
export function overlaps(a: Span, b: Span): boolean {
  return a.resourceId === b.resourceId && a.start < b.end && b.start < a.end;
}

/** Every span in `others` (except the candidate itself) that collides with the candidate. */
export function findConflicts<T extends Span>(candidate: Span, others: readonly T[]): T[] {
  return others.filter((other) => other.id !== candidate.id && overlaps(candidate, other));
}
