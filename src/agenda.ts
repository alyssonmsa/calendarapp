import { findConflicts } from "./conflicts";
import { TimeScale, dayDiff } from "./time-scale";

export type DateInput = Date | string | number;

export interface AgendaResource {
  id: string;
  title: string;
  subtitle?: string;
}

export interface AgendaEventInput {
  id: string;
  resourceId: string;
  start: DateInput;
  end: DateInput;
  title: string;
  subtitle?: string;
  /** Any CSS color. Used for the accent bar and a light tint. */
  color?: string;
  /** Set to false to lock this event in place. Defaults to true. */
  editable?: boolean;
  /** Free slot for your own data (ids, prices, plate numbers). Passed back untouched. */
  data?: unknown;
}

export interface AgendaEvent extends AgendaEventInput {
  start: Date;
  end: Date;
}

export interface EventPlacement {
  start: Date;
  end: Date;
  resourceId: string;
}

export interface EventChange extends EventPlacement {
  kind: "move" | "resize";
  /** The event as it was before the change. */
  event: AgendaEvent;
  previous: EventPlacement;
}

export interface SlotInfo {
  resourceId: string;
  start: Date;
}

export interface AgendaOptions {
  resources: AgendaResource[];
  events?: AgendaEventInput[];
  /** First visible day. Defaults to today. */
  start?: DateInput;
  /** Number of visible days. Defaults to 1. */
  days?: number;
  /** Defaults to 8. */
  dayStartHour?: number;
  /** Defaults to 18. */
  dayEndHour?: number;
  /** Drag and keyboard step, in minutes. Defaults to 30. */
  snapMinutes?: number;
  /** Allow two events on the same resource at the same time. Defaults to false. */
  allowOverlap?: boolean;
  /** Row height in px. Defaults to 72. */
  rowHeight?: number;
  /** Width of the resource label column in px. Defaults to 96. */
  labelWidth?: number;
  /** Minimum width of one day in px; wider ranges scroll horizontally. Defaults to 480. */
  minDayWidth?: number;
  /** BCP 47 locale for labels. Defaults to the browser locale. */
  locale?: string;
  /** How long a finger must rest on an event before dragging starts, in ms. Defaults to 350. */
  touchDelay?: number;
  /** Accessible name of the agenda. Defaults to "Agenda". */
  label?: string;
  /**
   * Called after a move or resize is dropped. The change is shown right away;
   * return false, or throw / reject, to put the event back where it was.
   */
  onEventChange?: (change: EventChange) => boolean | void | Promise<boolean | void>;
  onEventClick?: (event: AgendaEvent) => void;
  onSlotClick?: (slot: SlotInfo) => void;
}

interface Placement {
  startOff: number;
  endOff: number;
  row: number;
}

interface DragState extends Placement {
  pointerId: number;
  pointerType: string;
  kind: "move" | "resize";
  event: AgendaEvent;
  el: HTMLElement;
  originX: number;
  originY: number;
  active: boolean;
  timer?: ReturnType<typeof setTimeout>;
  preview?: Placement;
}

const DEFAULTS = {
  days: 1,
  dayStartHour: 8,
  dayEndHour: 18,
  snapMinutes: 30,
  allowOverlap: false,
  rowHeight: 72,
  labelWidth: 96,
  minDayWidth: 480,
  touchDelay: 350,
  label: "Agenda",
};

function toDate(value: DateInput): Date {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError(`Invalid date: ${String(value)}`);
  return date;
}

function normalize(input: AgendaEventInput): AgendaEvent {
  const event: AgendaEvent = { ...input, start: toDate(input.start), end: toDate(input.end) };
  if (event.end <= event.start) throw new RangeError(`Event ${event.id} must end after it starts`);
  return event;
}

function copy(event: AgendaEvent): AgendaEvent {
  return { ...event, start: new Date(event.start), end: new Date(event.end) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class Agenda {
  readonly root: HTMLElement;
  private opts: typeof DEFAULTS & AgendaOptions;
  private scale: TimeScale;
  private resources: AgendaResource[];
  private events = new Map<string, AgendaEvent>();
  private nodes = new Map<string, HTMLElement>();
  private body!: HTMLElement;
  private live!: HTMLElement;
  private nowLine?: HTMLElement;
  private nowTimer?: ReturnType<typeof setInterval>;
  private drag: DragState | null = null;
  private suppressClick = false;
  private timeFmt: Intl.DateTimeFormat;
  private dayFmt: Intl.DateTimeFormat;
  private weekdayFmt: Intl.DateTimeFormat;

  constructor(root: HTMLElement, options: AgendaOptions) {
    this.root = root;
    this.opts = { ...DEFAULTS, ...options };
    this.resources = [...options.resources];
    this.scale = this.makeScale(options.start ?? new Date(), this.opts.days);
    this.timeFmt = new Intl.DateTimeFormat(this.opts.locale, { hour: "2-digit", minute: "2-digit" });
    this.dayFmt = new Intl.DateTimeFormat(this.opts.locale, { weekday: "short", day: "2-digit", month: "2-digit" });
    this.weekdayFmt = new Intl.DateTimeFormat(this.opts.locale, { weekday: "short" });
    for (const input of options.events ?? []) this.events.set(input.id, normalize(input));
    this.render();
  }

  // ---------------------------------------------------------------- public API

  /** Replaces every event. */
  setEvents(events: AgendaEventInput[]): void {
    this.events = new Map(events.map((e) => [e.id, normalize(e)]));
    this.render();
  }

  /** Adds an event, or replaces the one with the same id. */
  upsertEvent(event: AgendaEventInput): void {
    this.events.set(event.id, normalize(event));
    this.render();
  }

  removeEvent(id: string): void {
    this.events.delete(id);
    this.render();
  }

  /** A copy of every event, with current times and resources. */
  getEvents(): AgendaEvent[] {
    return [...this.events.values()].map(copy);
  }

  setResources(resources: AgendaResource[]): void {
    this.resources = [...resources];
    this.render();
  }

  /** Shows another range of days. */
  setRange(start: DateInput, days: number = this.scale.days): void {
    this.scale = this.makeScale(start, days);
    this.render();
  }

  destroy(): void {
    this.endDrag();
    if (this.nowTimer) clearInterval(this.nowTimer);
    this.root.replaceChildren();
    this.root.classList.remove("ra");
  }

  // ---------------------------------------------------------------- rendering

  private makeScale(start: DateInput, days: number): TimeScale {
    return new TimeScale({
      start: toDate(start),
      days,
      dayStartHour: this.opts.dayStartHour,
      dayEndHour: this.opts.dayEndHour,
    });
  }

  private render(): void {
    this.endDrag();
    if (this.nowTimer) clearInterval(this.nowTimer);
    const { rowHeight, labelWidth, minDayWidth, label } = this.opts;
    const root = this.root;
    root.classList.add("ra");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", label);
    root.style.setProperty("--ra-row-height", `${rowHeight}px`);
    root.style.setProperty("--ra-label-width", `${labelWidth}px`);
    root.style.setProperty("--ra-days", String(this.scale.days));
    root.style.setProperty("--ra-min-day-width", `${minDayWidth}px`);

    const scroll = el("div", "ra-scroll");
    const inner = el("div", "ra-inner");
    const corner = el("div", "ra-corner");
    const header = this.renderHeader();
    const labels = el("div", "ra-labels");
    for (const resource of this.resources) {
      const cell = el("div", "ra-label");
      cell.append(el("span", "ra-label-title", resource.title));
      if (resource.subtitle) cell.append(el("span", "ra-label-subtitle", resource.subtitle));
      labels.append(cell);
    }

    const body = el("div", "ra-body");
    body.style.height = `${this.resources.length * rowHeight}px`;
    body.append(this.renderGrid());
    this.body = body;
    this.nodes.clear();
    for (const event of this.events.values()) {
      const node = this.renderEvent(event);
      this.nodes.set(event.id, node);
      body.append(node);
      this.place(event);
    }
    this.nowLine = el("div", "ra-now");
    this.nowLine.setAttribute("aria-hidden", "true");
    body.append(this.nowLine);

    inner.append(corner, header, labels, body);
    scroll.append(inner);
    this.live = el("div", "ra-sr");
    this.live.setAttribute("aria-live", "polite");
    root.replaceChildren(scroll, this.live);

    body.addEventListener("pointerdown", this.onPointerDown);
    body.addEventListener("click", this.onClick);
    body.addEventListener("keydown", this.onKeyDown);
    body.addEventListener("contextmenu", this.onContextMenu);
    body.addEventListener("touchmove", this.onTouchMove, { passive: false });

    this.updateNow();
    this.nowTimer = setInterval(() => this.updateNow(), 60_000);
  }

  private renderHeader(): HTMLElement {
    const header = el("div", "ra-header");
    const { days, minutesPerDay, totalMinutes } = this.scale;
    const hours = minutesPerDay / 60;
    const step = days === 1 ? 1 : days <= 3 ? 2 : 4;
    for (let d = 0; d < days; d++) {
      const dayStart = this.scale.toDate(d * minutesPerDay, "start");
      const dayText = this.dayFmt.format(dayStart);
      const day = el("div", "ra-day", dayText.charAt(0).toLocaleUpperCase(this.opts.locale) + dayText.slice(1));
      day.style.left = `${((d * minutesPerDay) / totalMinutes) * 100}%`;
      day.style.width = `${(minutesPerDay / totalMinutes) * 100}%`;
      header.append(day);
      for (let h = 0; h < hours; h += step) {
        const offset = d * minutesPerDay + h * 60;
        const tick = el("div", "ra-hour", this.timeFmt.format(this.scale.toDate(offset, "start")));
        tick.style.left = `${(offset / totalMinutes) * 100}%`;
        header.append(tick);
      }
    }
    return header;
  }

  private renderGrid(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const { days, minutesPerDay, totalMinutes } = this.scale;
    for (let r = 0; r < this.resources.length; r++) {
      const row = el("div", "ra-row");
      row.style.top = `${r * this.opts.rowHeight}px`;
      frag.append(row);
    }
    for (let offset = 60; offset < totalMinutes; offset += 60) {
      const line = el("div", offset % minutesPerDay === 0 ? "ra-line ra-line-day" : "ra-line");
      line.style.left = `${(offset / totalMinutes) * 100}%`;
      frag.append(line);
    }
    // Day boundaries that do not fall on a whole hour of the axis.
    for (let d = 1; d < days; d++) {
      if ((d * minutesPerDay) % 60 === 0) continue;
      const line = el("div", "ra-line ra-line-day");
      line.style.left = `${((d * minutesPerDay) / totalMinutes) * 100}%`;
      frag.append(line);
    }
    return frag;
  }

  private renderEvent(event: AgendaEvent): HTMLElement {
    const node = el("div", "ra-event");
    node.dataset.id = event.id;
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    if (event.color) node.style.setProperty("--ra-event-color", event.color);
    node.append(el("span", "ra-event-title", event.title));
    const meta = el("span", "ra-event-meta");
    node.append(meta);
    if (event.subtitle) node.append(el("span", "ra-event-subtitle", event.subtitle));
    const handle = el("span", "ra-resize");
    handle.setAttribute("aria-hidden", "true");
    node.append(handle);
    return node;
  }

  /** Positions an event's element from its current data. */
  private place(event: AgendaEvent): void {
    const node = this.nodes.get(event.id);
    if (!node) return;
    const row = this.resources.findIndex((r) => r.id === event.resourceId);
    if (row < 0 || !this.scale.intersects(event.start, event.end)) {
      node.hidden = true;
      return;
    }
    node.hidden = false;
    const clippedStart = event.start < this.scale.rangeStart;
    const clippedEnd = event.end > this.scale.rangeEnd;
    node.classList.toggle("ra-clipped-start", clippedStart);
    node.classList.toggle("ra-clipped-end", clippedEnd);
    node.classList.toggle("ra-readonly", !this.isEditable(event));
    this.position(node, {
      startOff: this.scale.toOffset(event.start),
      endOff: this.scale.toOffset(event.end),
      row,
    });
    const timeText = this.describeTime(event.start, event.end);
    (node.querySelector(".ra-event-meta") as HTMLElement).textContent = timeText;
    const resource = this.resources[row];
    const description = `${event.title}${event.subtitle ? `, ${event.subtitle}` : ""}, ${resource.title}, ${timeText}`;
    node.setAttribute("aria-label", description);
    node.title = description;
  }

  private position(node: HTMLElement, p: Placement): void {
    const total = this.scale.totalMinutes;
    node.style.left = `${(p.startOff / total) * 100}%`;
    node.style.width = `${(Math.max(p.endOff - p.startOff, 1) / total) * 100}%`;
    node.style.top = `${p.row * this.opts.rowHeight}px`;
  }

  private describeTime(start: Date, end: Date): string {
    if (dayDiff(start, end) === 0) {
      return `${this.timeFmt.format(start)}–${this.timeFmt.format(end)}`;
    }
    return `${this.weekdayFmt.format(start)} ${this.timeFmt.format(start)} → ${this.weekdayFmt.format(end)} ${this.timeFmt.format(end)}`;
  }

  private updateNow(): void {
    if (!this.nowLine) return;
    const now = new Date();
    const minute = now.getHours() * 60 + now.getMinutes();
    const visible =
      this.scale.intersects(now, new Date(now.getTime() + 1)) &&
      minute >= this.scale.dayStartMin &&
      minute < this.scale.dayEndMin;
    this.nowLine.hidden = !visible;
    if (visible) {
      this.nowLine.style.left = `${(this.scale.toOffset(now) / this.scale.totalMinutes) * 100}%`;
    }
  }

  private announce(message: string): void {
    this.live.textContent = message;
  }

  // ---------------------------------------------------------------- editing

  private isEditable(event: AgendaEvent): boolean {
    return (
      event.editable !== false &&
      event.start >= this.scale.rangeStart &&
      event.end <= this.scale.rangeEnd
    );
  }

  private placementOf(event: AgendaEvent): Placement {
    return {
      startOff: this.scale.toOffset(event.start),
      endOff: this.scale.toOffset(event.end),
      row: this.resources.findIndex((r) => r.id === event.resourceId),
    };
  }

  /** Validates a new placement, shows it, and asks the host app to confirm it. */
  private async commit(event: AgendaEvent, next: Placement, kind: "move" | "resize"): Promise<boolean> {
    const node = this.nodes.get(event.id);
    const resource = this.resources[next.row];
    const start = this.scale.toDate(next.startOff, "start");
    const end = this.scale.toDate(next.endOff, "end");
    const previous: EventPlacement = { start: event.start, end: event.end, resourceId: event.resourceId };

    if (
      start.getTime() === previous.start.getTime() &&
      end.getTime() === previous.end.getTime() &&
      resource.id === previous.resourceId
    ) {
      this.place(event);
      return false;
    }

    const conflicts = findConflicts({ id: event.id, resourceId: resource.id, start, end }, [...this.events.values()]);
    if (conflicts.length > 0 && !this.opts.allowOverlap) {
      this.place(event);
      this.flash(node, "ra-rejected");
      this.announce(`${event.title}: conflito com ${conflicts.map((c) => c.title).join(", ")}. Mantido no horário original.`);
      this.emit("agenda:conflict", { event: copy(event), start, end, resourceId: resource.id, conflicts: conflicts.map(copy) });
      return false;
    }

    const change: EventChange = { kind, event: copy(event), previous, start, end, resourceId: resource.id };
    if (!this.emit("agenda:change", change, true)) {
      this.place(event);
      return false;
    }

    Object.assign(event, { start, end, resourceId: resource.id });
    this.place(event);
    node?.classList.add("ra-pending");
    try {
      const result = await this.opts.onEventChange?.(change);
      if (result === false) throw new Error("rejected by onEventChange");
      this.announce(`${event.title} movido para ${resource.title}, ${this.describeTime(start, end)}.`);
      return true;
    } catch (error) {
      Object.assign(event, previous);
      this.place(event);
      this.flash(node, "ra-rejected");
      this.announce(`${event.title}: alteração não salva. Voltou ao horário original.`);
      this.emit("agenda:revert", { change, error });
      return false;
    } finally {
      node?.classList.remove("ra-pending");
    }
  }

  private emit(type: string, detail: unknown, cancelable = false): boolean {
    return this.root.dispatchEvent(new CustomEvent(type, { detail, cancelable, bubbles: true }));
  }

  private flash(node: HTMLElement | undefined, className: string): void {
    if (!node) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
    setTimeout(() => node.classList.remove(className), 400);
  }

  private eventFromTarget(target: EventTarget | null): { event: AgendaEvent; node: HTMLElement } | null {
    const node = (target as HTMLElement | null)?.closest?.(".ra-event") as HTMLElement | null;
    if (!node || !this.body.contains(node)) return null;
    const event = this.events.get(node.dataset.id ?? "");
    return event ? { event, node } : null;
  }

  // ---------------------------------------------------------------- pointer

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.drag) return;
    const hit = this.eventFromTarget(e.target);
    if (!hit || !this.isEditable(hit.event) || hit.node.classList.contains("ra-pending")) return;
    const kind = (e.target as HTMLElement).closest(".ra-resize") ? "resize" : "move";
    this.drag = {
      ...this.placementOf(hit.event),
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      kind,
      event: hit.event,
      el: hit.node,
      originX: e.clientX,
      originY: e.clientY,
      active: false,
    };
    if (e.pointerType === "touch") {
      this.drag.timer = setTimeout(() => this.activateDrag(), this.opts.touchDelay);
    }
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerCancel);
    window.addEventListener("keydown", this.onDragKey);
  };

  private activateDrag(): void {
    const d = this.drag;
    if (!d || d.active) return;
    d.active = true;
    d.el.classList.add("ra-dragging");
    try {
      d.el.setPointerCapture(d.pointerId);
    } catch {
      /* pointer already released */
    }
    if (d.pointerType === "touch") navigator.vibrate?.(10);
  }

  private onPointerMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const distance = Math.hypot(e.clientX - d.originX, e.clientY - d.originY);
    if (!d.active) {
      if (d.pointerType === "touch") {
        // The finger moved before the long press: the user is scrolling.
        if (distance > 10) this.endDrag();
        return;
      }
      if (distance < 4) return;
      this.activateDrag();
    }
    e.preventDefault();
    d.preview = this.computePreview(d, e.clientX, e.clientY);
    this.position(d.el, d.preview);
    const resource = this.resources[d.preview.row];
    const start = this.scale.toDate(d.preview.startOff, "start");
    const end = this.scale.toDate(d.preview.endOff, "end");
    const clash =
      !this.opts.allowOverlap &&
      findConflicts({ id: d.event.id, resourceId: resource.id, start, end }, [...this.events.values()]).length > 0;
    d.el.classList.toggle("ra-conflict", clash);
    (d.el.querySelector(".ra-event-meta") as HTMLElement).textContent = this.describeTime(start, end);
  };

  private computePreview(d: DragState, clientX: number, clientY: number): Placement {
    const rect = this.body.getBoundingClientRect();
    const total = this.scale.totalMinutes;
    const snap = this.opts.snapMinutes;
    const delta = ((clientX - d.originX) / Math.max(rect.width, 1)) * total;
    if (d.kind === "resize") {
      const endOff = clamp(this.scale.snap(d.endOff + delta, snap), Math.min(d.startOff + snap, total), total);
      return { startOff: d.startOff, endOff, row: d.row };
    }
    const duration = d.endOff - d.startOff;
    const startOff = clamp(this.scale.snap(d.startOff + delta, snap), 0, total - duration);
    const row = clamp(Math.floor((clientY - rect.top) / this.opts.rowHeight), 0, this.resources.length - 1);
    return { startOff, endOff: startOff + duration, row };
  }

  private onPointerUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const { active, preview, event, kind } = d;
    this.endDrag();
    if (!active) return;
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 0);
    if (preview) void this.commit(event, preview, kind);
    else this.place(event);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.endDrag();
    this.place(d.event);
  };

  private onDragKey = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this.drag) return;
    const event = this.drag.event;
    this.endDrag();
    this.place(event);
  };

  /** Prevents scrolling while a touch drag is active (requires a non-passive listener). */
  private onTouchMove = (e: TouchEvent): void => {
    if (this.drag?.active) e.preventDefault();
  };

  private onContextMenu = (e: Event): void => {
    // A long press on touch screens would otherwise open the context menu.
    if (this.drag || this.eventFromTarget(e.target)) e.preventDefault();
  };

  private endDrag(): void {
    const d = this.drag;
    if (!d) return;
    if (d.timer) clearTimeout(d.timer);
    d.el.classList.remove("ra-dragging", "ra-conflict");
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerCancel);
    window.removeEventListener("keydown", this.onDragKey);
    this.drag = null;
  }

  // ---------------------------------------------------------------- click and keyboard

  private onClick = (e: MouseEvent): void => {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const hit = this.eventFromTarget(e.target);
    if (hit) {
      this.opts.onEventClick?.(copy(hit.event));
      this.emit("agenda:eventclick", copy(hit.event));
      return;
    }
    const rect = this.body.getBoundingClientRect();
    if (rect.width <= 0 || this.resources.length === 0) return;
    const row = clamp(Math.floor((e.clientY - rect.top) / this.opts.rowHeight), 0, this.resources.length - 1);
    const raw = ((e.clientX - rect.left) / rect.width) * this.scale.totalMinutes;
    const snap = this.opts.snapMinutes;
    const startOff = clamp(Math.floor(raw / snap) * snap, 0, this.scale.totalMinutes - snap);
    const slot: SlotInfo = { resourceId: this.resources[row].id, start: this.scale.toDate(startOff, "start") };
    this.opts.onSlotClick?.(slot);
    this.emit("agenda:slotclick", slot);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const hit = this.eventFromTarget(e.target);
    if (!hit) return;
    const { event } = hit;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      this.opts.onEventClick?.(copy(event));
      this.emit("agenda:eventclick", copy(event));
      return;
    }
    const arrows = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    if (!arrows.includes(e.key) || !this.isEditable(event) || hit.node.classList.contains("ra-pending")) return;
    e.preventDefault();
    const p = this.placementOf(event);
    const step = this.opts.snapMinutes;
    const total = this.scale.totalMinutes;
    const duration = p.endOff - p.startOff;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const row = clamp(p.row + (e.key === "ArrowUp" ? -1 : 1), 0, this.resources.length - 1);
      void this.commit(event, { ...p, row }, "move");
      return;
    }
    const sign = e.key === "ArrowLeft" ? -1 : 1;
    if (e.shiftKey) {
      const endOff = clamp(p.endOff + sign * step, Math.min(p.startOff + step, total), total);
      void this.commit(event, { ...p, endOff }, "resize");
    } else {
      const startOff = clamp(p.startOff + sign * step, 0, total - duration);
      void this.commit(event, { ...p, startOff, endOff: startOff + duration }, "move");
    }
  };
}
