"use strict";
var CalendarApp = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    Agenda: () => Agenda,
    TimeScale: () => TimeScale,
    findConflicts: () => findConflicts,
    overlaps: () => overlaps
  });

  // src/conflicts.ts
  function overlaps(a, b) {
    return a.resourceId === b.resourceId && a.start < b.end && b.start < a.end;
  }
  function findConflicts(candidate, others) {
    return others.filter((other) => other.id !== candidate.id && overlaps(candidate, other));
  }

  // src/time-scale.ts
  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }
  function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }
  function dayDiff(a, b) {
    const ms = startOfDay(b).getTime() - startOfDay(a).getTime();
    return Math.round(ms / 864e5);
  }
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }
  var TimeScale = class {
    constructor(options) {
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
    get minutesPerDay() {
      return this.dayEndMin - this.dayStartMin;
    }
    get totalMinutes() {
      return this.minutesPerDay * this.days;
    }
    /** First instant of the visible range. */
    get rangeStart() {
      return this.toDate(0, "start");
    }
    /** Last instant of the visible range. */
    get rangeEnd() {
      return this.toDate(this.totalMinutes, "end");
    }
    /** Business minutes from the start of the range to `date`, clamped to the range. */
    toOffset(date) {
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
    toDate(offset, edge = "start") {
      const o = Math.round(clamp(offset, 0, this.totalMinutes));
      let dayIndex = Math.floor(o / this.minutesPerDay);
      let within = o - dayIndex * this.minutesPerDay;
      if (dayIndex >= this.days || edge === "end" && within === 0 && dayIndex > 0) {
        dayIndex -= 1;
        within = this.minutesPerDay;
      }
      const day = addDays(this.origin, dayIndex);
      return new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        0,
        this.dayStartMin + within
      );
    }
    /** Rounds an offset to the nearest multiple of `step` minutes. */
    snap(offset, step) {
      if (step <= 0) return offset;
      return Math.round(offset / step) * step;
    }
    /** True when [start, end) overlaps the visible range. */
    intersects(start, end) {
      return start < this.rangeEnd && end > this.rangeStart;
    }
  };

  // src/agenda.ts
  var DEFAULTS = {
    days: 1,
    dayStartHour: 8,
    dayEndHour: 18,
    snapMinutes: 30,
    allowOverlap: false,
    rowHeight: 72,
    labelWidth: 96,
    minDayWidth: 480,
    touchDelay: 350,
    label: "Agenda"
  };
  function toDate(value) {
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError(`Invalid date: ${String(value)}`);
    return date;
  }
  function normalize(input) {
    const event = { ...input, start: toDate(input.start), end: toDate(input.end) };
    if (event.end <= event.start) throw new RangeError(`Event ${event.id} must end after it starts`);
    return event;
  }
  function copy(event) {
    return { ...event, start: new Date(event.start), end: new Date(event.end) };
  }
  function clamp2(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  var Agenda = class {
    constructor(root, options) {
      this.events = /* @__PURE__ */ new Map();
      this.nodes = /* @__PURE__ */ new Map();
      this.drag = null;
      this.suppressClick = false;
      // ---------------------------------------------------------------- pointer
      this.onPointerDown = (e) => {
        if (e.button !== 0 || this.drag) return;
        const hit = this.eventFromTarget(e.target);
        if (!hit || !this.isEditable(hit.event) || hit.node.classList.contains("ra-pending")) return;
        const kind = e.target.closest(".ra-resize") ? "resize" : "move";
        this.drag = {
          ...this.placementOf(hit.event),
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          kind,
          event: hit.event,
          el: hit.node,
          originX: e.clientX,
          originY: e.clientY,
          active: false
        };
        if (e.pointerType === "touch") {
          this.drag.timer = setTimeout(() => this.activateDrag(), this.opts.touchDelay);
        }
        window.addEventListener("pointermove", this.onPointerMove);
        window.addEventListener("pointerup", this.onPointerUp);
        window.addEventListener("pointercancel", this.onPointerCancel);
        window.addEventListener("keydown", this.onDragKey);
      };
      this.onPointerMove = (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.pointerId) return;
        const distance = Math.hypot(e.clientX - d.originX, e.clientY - d.originY);
        if (!d.active) {
          if (d.pointerType === "touch") {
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
        const clash = !this.opts.allowOverlap && findConflicts({ id: d.event.id, resourceId: resource.id, start, end }, [...this.events.values()]).length > 0;
        d.el.classList.toggle("ra-conflict", clash);
        d.el.querySelector(".ra-event-meta").textContent = this.describeTime(start, end);
      };
      this.onPointerUp = (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.pointerId) return;
        const { active, preview, event, kind } = d;
        this.endDrag();
        if (!active) return;
        this.suppressClick = true;
        setTimeout(() => this.suppressClick = false, 0);
        if (preview) void this.commit(event, preview, kind);
        else this.place(event);
      };
      this.onPointerCancel = (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.pointerId) return;
        this.endDrag();
        this.place(d.event);
      };
      this.onDragKey = (e) => {
        if (e.key !== "Escape" || !this.drag) return;
        const event = this.drag.event;
        this.endDrag();
        this.place(event);
      };
      /** Prevents scrolling while a touch drag is active (requires a non-passive listener). */
      this.onTouchMove = (e) => {
        if (this.drag?.active) e.preventDefault();
      };
      this.onContextMenu = (e) => {
        if (this.drag || this.eventFromTarget(e.target)) e.preventDefault();
      };
      // ---------------------------------------------------------------- click and keyboard
      this.onClick = (e) => {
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
        const row = clamp2(Math.floor((e.clientY - rect.top) / this.opts.rowHeight), 0, this.resources.length - 1);
        const raw = (e.clientX - rect.left) / rect.width * this.scale.totalMinutes;
        const snap = this.opts.snapMinutes;
        const startOff = clamp2(Math.floor(raw / snap) * snap, 0, this.scale.totalMinutes - snap);
        const slot = { resourceId: this.resources[row].id, start: this.scale.toDate(startOff, "start") };
        this.opts.onSlotClick?.(slot);
        this.emit("agenda:slotclick", slot);
      };
      this.onKeyDown = (e) => {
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
          const row = clamp2(p.row + (e.key === "ArrowUp" ? -1 : 1), 0, this.resources.length - 1);
          void this.commit(event, { ...p, row }, "move");
          return;
        }
        const sign = e.key === "ArrowLeft" ? -1 : 1;
        if (e.shiftKey) {
          const endOff = clamp2(p.endOff + sign * step, Math.min(p.startOff + step, total), total);
          void this.commit(event, { ...p, endOff }, "resize");
        } else {
          const startOff = clamp2(p.startOff + sign * step, 0, total - duration);
          void this.commit(event, { ...p, startOff, endOff: startOff + duration }, "move");
        }
      };
      this.root = root;
      this.opts = { ...DEFAULTS, ...options };
      this.resources = [...options.resources];
      this.scale = this.makeScale(options.start ?? /* @__PURE__ */ new Date(), this.opts.days);
      this.timeFmt = new Intl.DateTimeFormat(this.opts.locale, { hour: "2-digit", minute: "2-digit" });
      this.dayFmt = new Intl.DateTimeFormat(this.opts.locale, { weekday: "short", day: "2-digit", month: "2-digit" });
      this.weekdayFmt = new Intl.DateTimeFormat(this.opts.locale, { weekday: "short" });
      for (const input of options.events ?? []) this.events.set(input.id, normalize(input));
      this.render();
    }
    // ---------------------------------------------------------------- public API
    /** Replaces every event. */
    setEvents(events) {
      this.events = new Map(events.map((e) => [e.id, normalize(e)]));
      this.render();
    }
    /** Adds an event, or replaces the one with the same id. */
    upsertEvent(event) {
      this.events.set(event.id, normalize(event));
      this.render();
    }
    removeEvent(id) {
      this.events.delete(id);
      this.render();
    }
    /** A copy of every event, with current times and resources. */
    getEvents() {
      return [...this.events.values()].map(copy);
    }
    setResources(resources) {
      this.resources = [...resources];
      this.render();
    }
    /** Shows another range of days. */
    setRange(start, days = this.scale.days) {
      this.scale = this.makeScale(start, days);
      this.render();
    }
    destroy() {
      this.endDrag();
      if (this.nowTimer) clearInterval(this.nowTimer);
      this.root.replaceChildren();
      this.root.classList.remove("ra");
    }
    // ---------------------------------------------------------------- rendering
    makeScale(start, days) {
      return new TimeScale({
        start: toDate(start),
        days,
        dayStartHour: this.opts.dayStartHour,
        dayEndHour: this.opts.dayEndHour
      });
    }
    render() {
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
      this.nowTimer = setInterval(() => this.updateNow(), 6e4);
    }
    renderHeader() {
      const header = el("div", "ra-header");
      const { days, minutesPerDay, totalMinutes } = this.scale;
      const hours = minutesPerDay / 60;
      const step = days === 1 ? 1 : days <= 3 ? 2 : 4;
      for (let d = 0; d < days; d++) {
        const dayStart = this.scale.toDate(d * minutesPerDay, "start");
        const dayText = this.dayFmt.format(dayStart);
        const day = el("div", "ra-day", dayText.charAt(0).toLocaleUpperCase(this.opts.locale) + dayText.slice(1));
        day.style.left = `${d * minutesPerDay / totalMinutes * 100}%`;
        day.style.width = `${minutesPerDay / totalMinutes * 100}%`;
        header.append(day);
        for (let h = 0; h < hours; h += step) {
          const offset = d * minutesPerDay + h * 60;
          const tick = el("div", "ra-hour", this.timeFmt.format(this.scale.toDate(offset, "start")));
          tick.style.left = `${offset / totalMinutes * 100}%`;
          header.append(tick);
        }
      }
      return header;
    }
    renderGrid() {
      const frag = document.createDocumentFragment();
      const { days, minutesPerDay, totalMinutes } = this.scale;
      for (let r = 0; r < this.resources.length; r++) {
        const row = el("div", "ra-row");
        row.style.top = `${r * this.opts.rowHeight}px`;
        frag.append(row);
      }
      for (let offset = 60; offset < totalMinutes; offset += 60) {
        const line = el("div", offset % minutesPerDay === 0 ? "ra-line ra-line-day" : "ra-line");
        line.style.left = `${offset / totalMinutes * 100}%`;
        frag.append(line);
      }
      for (let d = 1; d < days; d++) {
        if (d * minutesPerDay % 60 === 0) continue;
        const line = el("div", "ra-line ra-line-day");
        line.style.left = `${d * minutesPerDay / totalMinutes * 100}%`;
        frag.append(line);
      }
      return frag;
    }
    renderEvent(event) {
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
    place(event) {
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
        row
      });
      const timeText = this.describeTime(event.start, event.end);
      node.querySelector(".ra-event-meta").textContent = timeText;
      const resource = this.resources[row];
      const description = `${event.title}${event.subtitle ? `, ${event.subtitle}` : ""}, ${resource.title}, ${timeText}`;
      node.setAttribute("aria-label", description);
      node.title = description;
    }
    position(node, p) {
      const total = this.scale.totalMinutes;
      node.style.left = `${p.startOff / total * 100}%`;
      node.style.width = `${Math.max(p.endOff - p.startOff, 1) / total * 100}%`;
      node.style.top = `${p.row * this.opts.rowHeight}px`;
    }
    describeTime(start, end) {
      if (dayDiff(start, end) === 0) {
        return `${this.timeFmt.format(start)}\u2013${this.timeFmt.format(end)}`;
      }
      return `${this.weekdayFmt.format(start)} ${this.timeFmt.format(start)} \u2192 ${this.weekdayFmt.format(end)} ${this.timeFmt.format(end)}`;
    }
    updateNow() {
      if (!this.nowLine) return;
      const now = /* @__PURE__ */ new Date();
      const minute = now.getHours() * 60 + now.getMinutes();
      const visible = this.scale.intersects(now, new Date(now.getTime() + 1)) && minute >= this.scale.dayStartMin && minute < this.scale.dayEndMin;
      this.nowLine.hidden = !visible;
      if (visible) {
        this.nowLine.style.left = `${this.scale.toOffset(now) / this.scale.totalMinutes * 100}%`;
      }
    }
    announce(message) {
      this.live.textContent = message;
    }
    // ---------------------------------------------------------------- editing
    isEditable(event) {
      return event.editable !== false && event.start >= this.scale.rangeStart && event.end <= this.scale.rangeEnd;
    }
    placementOf(event) {
      return {
        startOff: this.scale.toOffset(event.start),
        endOff: this.scale.toOffset(event.end),
        row: this.resources.findIndex((r) => r.id === event.resourceId)
      };
    }
    /** Validates a new placement, shows it, and asks the host app to confirm it. */
    async commit(event, next, kind) {
      const node = this.nodes.get(event.id);
      const resource = this.resources[next.row];
      const start = this.scale.toDate(next.startOff, "start");
      const end = this.scale.toDate(next.endOff, "end");
      const previous = { start: event.start, end: event.end, resourceId: event.resourceId };
      if (start.getTime() === previous.start.getTime() && end.getTime() === previous.end.getTime() && resource.id === previous.resourceId) {
        this.place(event);
        return false;
      }
      const conflicts = findConflicts({ id: event.id, resourceId: resource.id, start, end }, [...this.events.values()]);
      if (conflicts.length > 0 && !this.opts.allowOverlap) {
        this.place(event);
        this.flash(node, "ra-rejected");
        this.announce(`${event.title}: conflito com ${conflicts.map((c) => c.title).join(", ")}. Mantido no hor\xE1rio original.`);
        this.emit("agenda:conflict", { event: copy(event), start, end, resourceId: resource.id, conflicts: conflicts.map(copy) });
        return false;
      }
      const change = { kind, event: copy(event), previous, start, end, resourceId: resource.id };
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
        this.announce(`${event.title}: altera\xE7\xE3o n\xE3o salva. Voltou ao hor\xE1rio original.`);
        this.emit("agenda:revert", { change, error });
        return false;
      } finally {
        node?.classList.remove("ra-pending");
      }
    }
    emit(type, detail, cancelable = false) {
      return this.root.dispatchEvent(new CustomEvent(type, { detail, cancelable, bubbles: true }));
    }
    flash(node, className) {
      if (!node) return;
      node.classList.remove(className);
      void node.offsetWidth;
      node.classList.add(className);
      setTimeout(() => node.classList.remove(className), 400);
    }
    eventFromTarget(target) {
      const node = target?.closest?.(".ra-event");
      if (!node || !this.body.contains(node)) return null;
      const event = this.events.get(node.dataset.id ?? "");
      return event ? { event, node } : null;
    }
    activateDrag() {
      const d = this.drag;
      if (!d || d.active) return;
      d.active = true;
      d.el.classList.add("ra-dragging");
      try {
        d.el.setPointerCapture(d.pointerId);
      } catch {
      }
      if (d.pointerType === "touch") navigator.vibrate?.(10);
    }
    computePreview(d, clientX, clientY) {
      const rect = this.body.getBoundingClientRect();
      const total = this.scale.totalMinutes;
      const snap = this.opts.snapMinutes;
      const delta = (clientX - d.originX) / Math.max(rect.width, 1) * total;
      if (d.kind === "resize") {
        const endOff = clamp2(this.scale.snap(d.endOff + delta, snap), Math.min(d.startOff + snap, total), total);
        return { startOff: d.startOff, endOff, row: d.row };
      }
      const duration = d.endOff - d.startOff;
      const startOff = clamp2(this.scale.snap(d.startOff + delta, snap), 0, total - duration);
      const row = clamp2(Math.floor((clientY - rect.top) / this.opts.rowHeight), 0, this.resources.length - 1);
      return { startOff, endOff: startOff + duration, row };
    }
    endDrag() {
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
  };
  return __toCommonJS(index_exports);
})();
//# sourceMappingURL=calendarapp.js.map
