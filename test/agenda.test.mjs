import { test, beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=app></div>", { pretendToBeVisual: true });
for (const key of ["window", "document", "HTMLElement", "CustomEvent", "KeyboardEvent", "MouseEvent", "navigator"]) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true });
}

const { Agenda } = await import("../dist/calendarapp.esm.js");

const d = (day, h, m = 0) => new Date(2026, 11, day, h, m);
const resources = [
  { id: "b1", title: "Box 1" },
  { id: "b2", title: "Box 2" },
];

let host;
const live = [];
beforeEach(() => {
  host = document.createElement("div");
  document.body.replaceChildren(host);
});
afterEach(() => {
  while (live.length) live.pop().destroy();
});
after(() => dom.window.close());

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (node, key, extra = {}) =>
  node.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra }));
const nodeOf = (id) => host.querySelector(`.ra-event[data-id="${id}"]`);

function make(options = {}) {
  const agenda = new Agenda(host, {
    resources,
    start: d(7, 0),
    days: 2,
    events: [
      { id: "polish", resourceId: "b1", start: d(7, 9), end: d(7, 13), title: "Polimento" },
      { id: "wash", resourceId: "b1", start: d(7, 14), end: d(7, 15), title: "Lavagem" },
      { id: "coat", resourceId: "b2", start: d(7, 9), end: d(8, 17), title: "Vitrificação" },
    ],
    ...options,
  });
  live.push(agenda);
  return agenda;
}

test("renders rows, labels and events", () => {
  make();
  assert.equal(host.querySelectorAll(".ra-label").length, 2);
  assert.equal(host.querySelectorAll(".ra-event").length, 3);
  const polish = nodeOf("polish");
  assert.equal(polish.style.left, `${(60 / 1200) * 100}%`);
  assert.equal(polish.style.width, `${(240 / 1200) * 100}%`);
  assert.match(polish.getAttribute("aria-label"), /Polimento, Box 1/);
});

test("a multi-day job spans the collapsed night", () => {
  make();
  const coat = nodeOf("coat");
  assert.equal(coat.style.width, `${(1080 / 1200) * 100}%`);
  assert.equal(coat.style.top, "72px");
});

test("moving with the keyboard reports the new times", async () => {
  const changes = [];
  const agenda = make({ onEventChange: (c) => void changes.push(c) });
  press(nodeOf("polish"), "ArrowRight");
  await flush();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, "move");
  assert.deepEqual(changes[0].start, d(7, 9, 30));
  assert.deepEqual(changes[0].end, d(7, 13, 30));
  assert.deepEqual(changes[0].previous.start, d(7, 9));
  const saved = agenda.getEvents().find((e) => e.id === "polish");
  assert.deepEqual(saved.start, d(7, 9, 30));
});

test("moving to another resource with the arrow keys", async () => {
  const agenda = make();
  // Box 2 is busy with the vitrificação until 17:00 on day 8, so 17:00-18:00 is free.
  agenda.upsertEvent({ id: "late", resourceId: "b1", start: d(8, 17), end: d(8, 18), title: "Lavagem" });
  press(nodeOf("late"), "ArrowDown");
  await flush();
  assert.equal(agenda.getEvents().find((e) => e.id === "late").resourceId, "b2");
});

test("shift + arrow resizes the end", async () => {
  const agenda = make();
  press(nodeOf("wash"), "ArrowRight", { shiftKey: true });
  await flush();
  const wash = agenda.getEvents().find((e) => e.id === "wash");
  assert.deepEqual(wash.start, d(7, 14));
  assert.deepEqual(wash.end, d(7, 15, 30));
});

test("a conflicting move is refused and announced", async () => {
  const conflicts = [];
  const changes = [];
  const agenda = make({ onEventChange: (c) => void changes.push(c) });
  host.addEventListener("agenda:conflict", (e) => conflicts.push(e.detail));
  // Polimento (09-13) moved down to Box 2 would collide with the vitrificação.
  press(nodeOf("polish"), "ArrowDown");
  await flush();
  assert.equal(changes.length, 0);
  assert.equal(conflicts.length, 1);
  assert.equal(agenda.getEvents().find((e) => e.id === "polish").resourceId, "b1");
  assert.match(host.querySelector(".ra-sr").textContent, /conflito com Vitrificação/);
});

test("allowOverlap lets events share a resource", async () => {
  const agenda = make({ allowOverlap: true });
  press(nodeOf("polish"), "ArrowDown");
  await flush();
  assert.equal(agenda.getEvents().find((e) => e.id === "polish").resourceId, "b2");
});

test("a rejected save puts the event back", async () => {
  const reverts = [];
  const agenda = make({ onEventChange: async () => false });
  host.addEventListener("agenda:revert", (e) => reverts.push(e.detail));
  press(nodeOf("wash"), "ArrowRight");
  await flush();
  assert.equal(reverts.length, 1);
  assert.deepEqual(agenda.getEvents().find((e) => e.id === "wash").start, d(7, 14));
});

test("a failed request puts the event back", async () => {
  const agenda = make({
    onEventChange: () => Promise.reject(new Error("offline")),
  });
  press(nodeOf("wash"), "ArrowLeft");
  await flush();
  assert.deepEqual(agenda.getEvents().find((e) => e.id === "wash").start, d(7, 14));
});

test("cancelling the agenda:change DOM event blocks the change", async () => {
  const agenda = make();
  host.addEventListener("agenda:change", (e) => e.preventDefault());
  press(nodeOf("wash"), "ArrowRight");
  await flush();
  assert.deepEqual(agenda.getEvents().find((e) => e.id === "wash").start, d(7, 14));
});

test("locked events do not move", async () => {
  const changes = [];
  const agenda = make({ onEventChange: (c) => void changes.push(c) });
  agenda.upsertEvent({ id: "lock", resourceId: "b1", start: d(8, 9), end: d(8, 10), title: "Fixo", editable: false });
  press(nodeOf("lock"), "ArrowRight");
  await flush();
  assert.equal(changes.length, 0);
  assert.ok(nodeOf("lock").classList.contains("ra-readonly"));
});

test("Enter opens the event", () => {
  const opened = [];
  make({ onEventClick: (e) => opened.push(e.id) });
  press(nodeOf("wash"), "Enter");
  assert.deepEqual(opened, ["wash"]);
});

test("accepts ISO strings from a server", () => {
  const agenda = make({
    events: [{ id: "x", resourceId: "b1", start: "2026-12-07T10:00:00", end: "2026-12-07T11:00:00", title: "API" }],
  });
  assert.deepEqual(agenda.getEvents()[0].start, d(7, 10));
});

test("setRange hides events outside the new range", () => {
  const agenda = make();
  agenda.setRange(d(14, 0), 1);
  assert.equal(nodeOf("polish").hidden, true);
});

test("destroy clears the host", () => {
  const agenda = make();
  agenda.destroy();
  assert.equal(host.children.length, 0);
});
