# calendarapp

A dependency-free resource agenda for the browser. Each row is a resource (a service bay, a room, a chair, a staff member) and each block is an appointment you can drag to another time or another resource.

Built for small service businesses (car detailing, salons, clinics) and for server-rendered apps (Django, Rails, Laravel, HTMX) that need one rich, interactive screen without adopting a frontend framework.

![Agenda with three bays over three days](docs/screenshot.png)

## Features

- **Resources as rows**, any number of visible days, working hours per day (nights are collapsed).
- **Drag to move** between times and resources, **drag the right edge to resize**.
- **Multi-day jobs** (a two-day ceramic coating, for example) render as one continuous block.
- **Conflict detection**: a drop that collides with another appointment on the same resource is refused and put back. Can be turned off with `allowOverlap`.
- **Optimistic saves**: the change shows at once; if your server says no, the block goes back.
- **Touch**: long-press to drag, a quick swipe still scrolls.
- **Keyboard**: Tab to an appointment, arrows to move, Shift + arrows to resize, Enter to open.
- **Screen readers**: every block has a full label and changes are announced.
- **Dark mode**, theming through CSS variables, locale-aware labels (`Intl`).
- About 5 KB of JavaScript and 2 KB of CSS, minified and gzipped. No dependencies.

## Try the demo

```bash
git clone https://github.com/alyssonmsa/calendarapp.git
cd calendarapp
open demo/index.html   # or just double-click it
```

The built files in `dist/` are committed, so the demo works without installing anything.

## Install

### Script tag

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/alyssonmsa/calendarapp@v0.1.0/dist/calendarapp.css">
<script src="https://cdn.jsdelivr.net/gh/alyssonmsa/calendarapp@v0.1.0/dist/calendarapp.min.js"></script>
<!-- exposes window.CalendarApp -->
```

Or copy `dist/calendarapp.min.js` and `dist/calendarapp.css` into your static files.

### ES module

```js
import { Agenda } from "./dist/calendarapp.esm.js";
```

## Usage

```html
<div id="agenda"></div>
<script>
  const agenda = new CalendarApp.Agenda(document.getElementById("agenda"), {
    locale: "pt-BR",
    start: new Date(),          // first visible day
    days: 3,                    // visible days
    dayStartHour: 8,
    dayEndHour: 18,
    snapMinutes: 30,
    resources: [
      { id: "bay1", title: "Bay 1", subtitle: "Washing" },
      { id: "bay2", title: "Bay 2", subtitle: "Polishing" },
    ],
    events: [
      {
        id: "42",
        resourceId: "bay1",
        start: "2026-12-07T09:00:00",
        end: "2026-12-07T13:00:00",
        title: "Polishing",
        subtitle: "Hilux · pickup",
        color: "#6d5dd3",
      },
    ],
    async onEventChange(change) {
      // change = { kind, event, previous, start, end, resourceId }
      const ok = await saveSomewhere(change);
      return ok; // return false (or throw) to put the block back
    },
    onEventClick(event) { /* open details */ },
    onSlotClick({ resourceId, start }) { /* create an appointment */ },
  });
</script>
```

### Options

| Option | Default | Description |
| --- | --- | --- |
| `resources` | required | `{ id, title, subtitle? }[]`, one row each. |
| `events` | `[]` | `{ id, resourceId, start, end, title, subtitle?, color?, editable?, data? }[]`. Dates can be `Date`, ISO strings or timestamps. |
| `start` | today | First visible day. |
| `days` | `1` | Number of visible days. |
| `dayStartHour` / `dayEndHour` | `8` / `18` | Working window shown for each day. |
| `snapMinutes` | `30` | Step for dragging and keyboard moves. |
| `allowOverlap` | `false` | Allow two appointments on the same resource at the same time. |
| `rowHeight` | `72` | Row height in px. |
| `labelWidth` | `96` | Width of the resource column in px. |
| `minDayWidth` | `480` | Minimum width of a day in px; wider ranges scroll horizontally. |
| `touchDelay` | `350` | Long-press time before a touch drag starts, in ms. |
| `locale` | browser | Locale for day and time labels. |
| `label` | `"Agenda"` | Accessible name of the component. |
| `onEventChange` | none | Called after a move or resize. Return `false` or reject to undo. |
| `onEventClick` | none | Called on click, tap or Enter. |
| `onSlotClick` | none | Called when an empty slot is clicked, with the snapped start time. |

Set `editable: false` on an event to lock it. Events that extend past the visible range are shown clipped and locked until you navigate to them.

### Methods

| Method | Description |
| --- | --- |
| `setEvents(events)` | Replaces every event. |
| `upsertEvent(event)` | Adds an event or replaces the one with the same id. |
| `removeEvent(id)` | Removes an event. |
| `getEvents()` | Returns copies of the current events. |
| `setResources(resources)` | Replaces the rows. |
| `setRange(start, days?)` | Shows another range of days. |
| `destroy()` | Removes listeners, timers and markup. |

### DOM events

Every event bubbles from the container, so they also work with HTMX `hx-trigger` or any event listener.

| Event | `detail` | Notes |
| --- | --- | --- |
| `agenda:change` | same as `onEventChange` | Cancelable: `preventDefault()` refuses the change. |
| `agenda:conflict` | `{ event, start, end, resourceId, conflicts }` | A drop collided and was refused. |
| `agenda:revert` | `{ change, error }` | The save failed and the block went back. |
| `agenda:eventclick` | the event | |
| `agenda:slotclick` | `{ resourceId, start }` | |

## With Django

Render the data in the template, save with a small view:

```html
{{ resources|json_script:"agenda-resources" }}
{{ events|json_script:"agenda-events" }}
<div id="agenda"></div>
<script>
  const csrf = "{{ csrf_token }}";
  new CalendarApp.Agenda(document.getElementById("agenda"), {
    locale: "pt-BR",
    resources: JSON.parse(document.getElementById("agenda-resources").textContent),
    events: JSON.parse(document.getElementById("agenda-events").textContent),
    async onEventChange({ event, start, end, resourceId }) {
      const response = await fetch(`/agenda/${event.id}/move/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({ start: start.toISOString(), end: end.toISOString(), resource: resourceId }),
      });
      return response.ok; // a 409 from the server puts the block back
    },
  });
</script>
```

Always validate again on the server: the client-side conflict check is for a good experience, not for data integrity.

## Browser support

Current Chrome, Edge, Firefox and Safari, on desktop and mobile. The stylesheet uses `color-mix()`.

## Development

```bash
npm install
npm run build      # dist/ (ESM, IIFE, minified IIFE, CSS, type declarations)
npm test           # build + unit and DOM tests (node:test + jsdom)
```

Source lives in `src/`: `time-scale.ts` maps dates to the collapsed time axis, `conflicts.ts` checks overlaps, and `agenda.ts` is the component.

## Em português

Agenda por recurso sem dependências: cada linha é um box, sala ou profissional, e cada bloco é um agendamento que pode ser arrastado para outro horário ou outro recurso. Suporta serviços de vários dias, detecção de conflito, toque (toque longo para arrastar), teclado e leitores de tela. Feito para apps renderizados no servidor, como Django + HTMX.

## License

[MIT](LICENSE)
