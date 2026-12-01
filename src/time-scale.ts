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

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Whole calendar days from `a` to `b` (local time, DST safe). */
export function dayDiff(a: Date, b: Date): number {
  const ms = startOfDay(b).getTime() - startOfDay(a).getTime();
  return Math.round(ms / 86_400_000);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class TimeScale {
  readonly origin: Date;
  readonly days: number;
  readonly dayStartMin: number;
  readonly dayEndMin: number;

  constructor(options: ScaleOptions) {
    const { start, days, dayStartHour, dayEndHour } = options;
    if (!Number.isInteger(days) || days < 1) {
      throw new RangeError("days must be a positive integer");
    }
    if (dayStartHour < 0 || dayEndHour > 24 || dayEndHour <= dayStartHour) {
      throw new RangeError("expected 0 <= dayStartHour < dayEndHour <= 24");
    }
    this.origin = startOfDay(start);
    this.days = days;
    this.dayStartMin = Math.round(dayStartHour * 60);
    this.dayEndMin = Math.round(dayEndHour * 60);
  }

  get minutesPerDay(): number {
    return this.dayEndMin - this.dayStartMin;
  }

  get totalMinutes(): number {
    return this.minutesPerDay * this.days;
  }

  /** First instant of the visible range. */
  get rangeStart(): Date {
    return this.toDate(0, "start");
  }

  /** Last instant of the visible range. */
  get rangeEnd(): Date {
    return this.toDate(this.totalMinutes, "end");
  }

  /** Business minutes from the start of the range to `date`, clamped to the range. */
  toOffset(date: Date): number {
    const dayIndex = dayDiff(this.origin, date);
    if (dayIndex < 0) return 0;
    if (dayIndex >= this.days) return this.totalMinutes;
    const minuteOfDay = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
    const within = clamp(minuteOfDay - this.dayStartMin, 0, this.minutesPerDay);
    return dayIndex * this.minutesPerDay + within;
  }

  /**
   * Inverse of toOffset, rounded to whole minutes.
   *
   * An offset that falls exactly on a boundary between two days is ambiguous:
   * it is both the end of one day and the start of the next. Use
   * edge "start" for start times and "end" for end times.
   */
  toDate(offset: number, edge: Edge = "start"): Date {
    const o = Math.round(clamp(offset, 0, this.totalMinutes));
    let dayIndex = Math.floor(o / this.minutesPerDay);
    let within = o - dayIndex * this.minutesPerDay;
    if (dayIndex >= this.days || (edge === "end" && within === 0 && dayIndex > 0)) {
      dayIndex -= 1;
      within = this.minutesPerDay;
    }
    const day = addDays(this.origin, dayIndex);
    return new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      0,
      this.dayStartMin + within,
    );
  }

  /** Rounds an offset to the nearest multiple of `step` minutes. */
  snap(offset: number, step: number): number {
    if (step <= 0) return offset;
    return Math.round(offset / step) * step;
  }

  /** True when [start, end) overlaps the visible range. */
  intersects(start: Date, end: Date): boolean {
    return start < this.rangeEnd && end > this.rangeStart;
  }
}
