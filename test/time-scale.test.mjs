import { test } from "node:test";
import assert from "node:assert/strict";
import { TimeScale, findConflicts, overlaps } from "../dist/calendarapp.esm.js";

const d = (day, h, m = 0) => new Date(2026, 11, day, h, m);
const scale = new TimeScale({ start: d(7, 0), days: 3, dayStartHour: 8, dayEndHour: 18 });

test("measures the business window", () => {
  assert.equal(scale.minutesPerDay, 600);
  assert.equal(scale.totalMinutes, 1800);
  assert.deepEqual(scale.rangeStart, d(7, 8));
  assert.deepEqual(scale.rangeEnd, d(9, 18));
});

test("maps dates to offsets, collapsing nights", () => {
  assert.equal(scale.toOffset(d(7, 8)), 0);
  assert.equal(scale.toOffset(d(7, 9, 30)), 90);
  assert.equal(scale.toOffset(d(8, 8)), 600);
  assert.equal(scale.toOffset(d(7, 22)), 600, "after hours clamps to the end of that day");
  assert.equal(scale.toOffset(d(7, 6)), 0, "before hours clamps to the start of that day");
  assert.equal(scale.toOffset(d(1, 12)), 0, "before the range");
  assert.equal(scale.toOffset(d(20, 12)), 1800, "after the range");
});

test("maps offsets back to dates on the right side of day boundaries", () => {
  assert.deepEqual(scale.toDate(90), d(7, 9, 30));
  assert.deepEqual(scale.toDate(600, "start"), d(8, 8));
  assert.deepEqual(scale.toDate(600, "end"), d(7, 18));
  assert.deepEqual(scale.toDate(1800, "end"), d(9, 18));
  assert.deepEqual(scale.toDate(0, "end"), d(7, 8));
});

test("round-trips every snapped offset", () => {
  for (let off = 0; off <= scale.totalMinutes; off += 30) {
    assert.equal(scale.toOffset(scale.toDate(off, "start")), off === 1800 ? 1800 : off);
    assert.equal(scale.toOffset(scale.toDate(off, "end")), off);
  }
});

test("a multi-day job keeps its business duration", () => {
  const start = d(7, 9);
  const end = d(8, 17);
  assert.equal(scale.toOffset(end) - scale.toOffset(start), 540 + 540);
});

test("snaps to the nearest step", () => {
  assert.equal(scale.snap(44, 30), 30);
  assert.equal(scale.snap(46, 30), 60);
  assert.equal(scale.snap(46, 0), 46);
});

test("rejects invalid windows", () => {
  assert.throws(() => new TimeScale({ start: d(7, 0), days: 0, dayStartHour: 8, dayEndHour: 18 }), RangeError);
  assert.throws(() => new TimeScale({ start: d(7, 0), days: 1, dayStartHour: 18, dayEndHour: 8 }), RangeError);
});

test("detects conflicts only on the same resource", () => {
  const a = { id: "a", resourceId: "box1", start: d(7, 9), end: d(7, 11) };
  const b = { id: "b", resourceId: "box1", start: d(7, 10), end: d(7, 12) };
  const c = { id: "c", resourceId: "box2", start: d(7, 10), end: d(7, 12) };
  const touching = { id: "t", resourceId: "box1", start: d(7, 11), end: d(7, 12) };
  assert.equal(overlaps(a, b), true);
  assert.equal(overlaps(a, c), false);
  assert.equal(overlaps(a, touching), false, "back-to-back is not a conflict");
  assert.deepEqual(findConflicts(a, [a, b, c, touching]).map((x) => x.id), ["b"]);
});
