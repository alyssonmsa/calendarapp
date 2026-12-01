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
export declare class Agenda {
    readonly root: HTMLElement;
    private opts;
    private scale;
    private resources;
    private events;
    private nodes;
    private body;
    private live;
    private nowLine?;
    private nowTimer?;
    private drag;
    private suppressClick;
    private timeFmt;
    private dayFmt;
    private weekdayFmt;
    constructor(root: HTMLElement, options: AgendaOptions);
    /** Replaces every event. */
    setEvents(events: AgendaEventInput[]): void;
    /** Adds an event, or replaces the one with the same id. */
    upsertEvent(event: AgendaEventInput): void;
    removeEvent(id: string): void;
    /** A copy of every event, with current times and resources. */
    getEvents(): AgendaEvent[];
    setResources(resources: AgendaResource[]): void;
    /** Shows another range of days. */
    setRange(start: DateInput, days?: number): void;
    destroy(): void;
    private makeScale;
    private render;
    private renderHeader;
    private renderGrid;
    private renderEvent;
    /** Positions an event's element from its current data. */
    private place;
    private position;
    private describeTime;
    private updateNow;
    private announce;
    private isEditable;
    private placementOf;
    /** Validates a new placement, shows it, and asks the host app to confirm it. */
    private commit;
    private emit;
    private flash;
    private eventFromTarget;
    private onPointerDown;
    private activateDrag;
    private onPointerMove;
    private computePreview;
    private onPointerUp;
    private onPointerCancel;
    private onDragKey;
    /** Prevents scrolling while a touch drag is active (requires a non-passive listener). */
    private onTouchMove;
    private onContextMenu;
    private endDrag;
    private onClick;
    private onKeyDown;
}
