/**
 * Maps dates to a continuous "business minutes" axis and back.
 *
 * The visible range is a sequence of days, and each day shows only the
 * working window [dayStartHour, dayEndHour). Nights are collapsed, so a
 * service that starts Monday 09:00 and ends Tuesday 17:00 is one continuous
 * bar: Monday 09:00-18:00 followed directly by Tuesday 08:00-17:00.
 */
export interface ScaleOptions {
    /** First visible day. Only the calendar date is used. */
    start: Date;
    /** Number of visible days (>= 1). */
    days: number;
    /** First visible hour of each day, 0-23. */
    dayStartHour: number;
    /** Hour where each day ends, 1-24, greater than dayStartHour. */
    dayEndHour: number;
}
/** Which side of a day boundary an offset belongs to. */
export type Edge = "start" | "end";
export declare function startOfDay(date: Date): Date;
export declare function addDays(date: Date, days: number): Date;
/** Whole calendar days from `a` to `b` (local time, DST safe). */
export declare function dayDiff(a: Date, b: Date): number;
export declare class TimeScale {
    readonly origin: Date;
    readonly days: number;
    readonly dayStartMin: number;
    readonly dayEndMin: number;
    constructor(options: ScaleOptions);
    get minutesPerDay(): number;
    get totalMinutes(): number;
    /** First instant of the visible range. */
    get rangeStart(): Date;
    /** Last instant of the visible range. */
    get rangeEnd(): Date;
    /** Business minutes from the start of the range to `date`, clamped to the range. */
    toOffset(date: Date): number;
    /**
     * Inverse of toOffset, rounded to whole minutes.
     *
     * An offset that falls exactly on a boundary between two days is ambiguous:
     * it is both the end of one day and the start of the next. Use
     * edge "start" for start times and "end" for end times.
     */
    toDate(offset: number, edge?: Edge): Date;
    /** Rounds an offset to the nearest multiple of `step` minutes. */
    snap(offset: number, step: number): number;
    /** True when [start, end) overlaps the visible range. */
    intersects(start: Date, end: Date): boolean;
}
