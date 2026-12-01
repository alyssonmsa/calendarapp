export interface Span {
    id: string;
    resourceId: string;
    start: Date;
    end: Date;
}
/** True when both spans use the same resource and their times overlap. Touching ends do not overlap. */
export declare function overlaps(a: Span, b: Span): boolean;
/** Every span in `others` (except the candidate itself) that collides with the candidate. */
export declare function findConflicts<T extends Span>(candidate: Span, others: readonly T[]): T[];
