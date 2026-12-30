import { Calc, activePause, activeWork, endAfter, pauseStart, validate } from "./calc.js";
import { csvName, monthCsv } from "./csv.js";
import {
  WEEKDAYS, addMonths, clock, clockShort, duration, durationShort, formatDate, formatDateLong, formatDateMedium,
  formatMonth, localDate, localTime, monthOf, now, signed, toEpoch, weekday, weekdayShort,
} from "./dates.js";
import { REGIONAL, STATES } from "./holidays.js";
import { KEY, Store } from "./store.js";
import { card, dateRow, durationDialog, h, icon, openDialog, switchRow, timeFields, toast, valueRow } from "./ui.js";

const CANCEL = { label: "Abbrechen" };
const main = document.getElementById("main");
const nav = document.getElementById("nav");

// Auf dem iPhone haben Safari und die App auf dem Home-Bildschirm getrennte Daten.
const inIosBrowser = navigator.standalone === false && navigator.maxTouchPoints > 0;
let useBrowser = false;

let store;
let calc;
/** Funktionen, die jede Sekunde nur die laufenden Anzeigen erneuern. */
let live = [];
/** Ändert sich dieser Wert, wird die Ansicht ganz neu aufgebaut. */
let shownState = "";
const scrollOf = new Map();
let shownHash = "";

// --- Rahmen ---

const today = () => localDate(now());
const go = (hash) => { location.hash = hash; };

/** Führt eine Änderung aus, ohne neu zu zeichnen. Meldet, wenn der Browser nicht speichern kann. */
function quietly(change) {
  try {
    return change();
  } catch (error) {
    console.error(error);
    toast("Das konnte nicht gespeichert werden. Ist der Speicher voll?");
    return undefined;
  }
}

/** Führt eine Änderung aus und zeichnet neu. */
function act(change) {
  const result = quietly(change);
  render();
  return result;
}

function watch(update) {
  update();
  live.push(update);
}

function state() {
  const forgotten = calc.looksForgotten(now());
  return `${today()} ${forgotten}`;
}

function render() {
  const focused = document.activeElement?.id;
  live = [];
  calc = new Calc(store.data);
  shownState = state();

  const [route, argument] = location.hash.slice(1).split("/");
  const ready = store.data.settings.setupDone;
  const views = {
    monat: () => monthView(/^\d{4}-\d{2}$/.test(argument) ? argument : monthOf(today())),
    tag: () => dayView(/^\d{4}-\d{2}-\d{2}$/.test(argument) ? argument : today()),
    einstellungen: settingsView,
    zeiten: () => scheduleView(argument),
  };
  let view;
  if (!ready) view = inIosBrowser && !useBrowser ? installView() : setupView();
  else view = (views[route] ?? todayView)();
  main.replaceChildren(view);

  nav.hidden = !ready || route === "tag" || route === "zeiten";
  nav.replaceChildren(...[
    ["heute", "Heute", "clock"], ["monat", "Monat", "calendar"], ["einstellungen", "Einstellungen", "tune"],
  ].map(([target, label, symbol]) => h("a", {
    href: `#${target}`, "aria-current": target === (route in views ? route : "heute") && "page",
  }, h("span", {}, icon(symbol)), label)));
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

function navigate() {
  scrollOf.set(shownHash, scrollY);
  shownHash = location.hash;
  document.querySelector("dialog")?.close();
  render();
  // Aus einem Tag zurück im Monat steht man wieder an derselben Stelle.
  scrollTo(0, shownHash.startsWith("#monat") ? scrollOf.get(shownHash) ?? 0 : 0);
}

/** Zurück zur vorigen Ansicht oder, wenn die App direkt hier geöffnet wurde, zu `fallback`. */
const leave = (fallback) => (scrollOf.size > 0 ? history.back() : go(fallback));
const back = (fallback) => h("button", {
  class: "icon-button", type: "button", "aria-label": "Zurück", onclick: () => leave(fallback),
}, icon("back"));

const outline = (label, onclick) => h("button", { class: "outline", type: "button", onclick }, label);
const textButton = (label, onclick, props = {}) =>
  h("button", { class: "text-button", type: "button", onclick, ...props }, label);

function balance(seconds, big = true) {
  const tone = seconds > 0 ? "plus" : seconds < 0 ? "minus" : "zero";
  return h("span", { class: `${tone}${big ? " balance" : ""}` }, signed(seconds));
}

const sumRow = (label, seconds) => h("div", { class: "spread sum" }, h("span", {}, label), balance(seconds));

/** Speichert bei jeder Eingabe, ohne neu zu zeichnen. */
function noteField(date, note) {
  const area = h("textarea", {
    id: "note", rows: 2,
    oninput: () => quietly(() => store.updateDay(date, { note: area.value })),
  }, note);
  return h("label", { class: "field" }, h("span", {}, "Notiz"), area);
}

// --- Heute ---

function todayView() {
  const active = activeWork(store.data);
  const paused = activePause(store.data);
  // Läuft die Arbeit seit gestern, geht es hier weiter um den gestrigen Tag.
  const date = active?.date ?? today();
  const forgotten = calc.looksForgotten(now());
  // Ein vergessener Feierabend von gestern wird nicht durch eine Krankmeldung von heute beendet.
  const goesHomeSick = active !== null && !forgotten;
  const first = calc.day(date, now(), today());

  const timer = h("div", { class: "timer", role: "timer" });
  const bar = h("div");
  const remaining = h("span");
  const pauseInfo = h("p", { class: "muted small" });
  watch(() => {
    const time = now();
    const day = calc.day(date, time, today());
    timer.textContent = duration(day.worked);
    remaining.textContent = remainingText(day, active, time);
    pauseInfo.textContent = pauseText(day);
    if (day.target > 0) bar.style.width = `${Math.min(100, ((day.worked + day.credit) / day.target) * 100)}%`;
  });

  const button = (label, symbol, onclick, stop) =>
    h("button", { class: `main-button${stop ? " stop" : ""}`, type: "button", onclick }, icon(symbol), label);
  let mainButton;
  if (!active) mainButton = button("Arbeit starten", "play", () => act(() => store.start()));
  else if (forgotten) mainButton = button("Feierabend nachtragen", "clock", lateFinishDialog);
  else mainButton = button("Feierabend", "stop", () => finish(), true);

  const time = now();
  const month = monthOf(today());
  return h("div", { class: "view" },
    h("h1", {}, formatDateMedium(date)),
    card(
      h("p", { class: "muted" }, statusText(first, active, paused)),
      timer,
      first.target > 0 && h("div", { class: "track" }, bar),
      first.target > 0 && h("div", { class: "spread small" }, h("span", {}, `Soll ${durationShort(first.target)}`), remaining),
      pauseInfo,
      forgotten && h("p", { class: "error" }, "Hast du den Feierabend vergessen? Dann trag hier nach, wann Schluss war."),
      mainButton,
      active && h("div", { class: "pair" },
        paused ? outline("Weiterarbeiten", () => act(() => store.resume()))
          : outline("Pause", () => act(() => store.pause())),
        forgotten ? outline("Jetzt beenden", () => finish()) : outline("Schluss war früher", lateFinishDialog)),
    ),
    h("div", { class: "pair" },
      outline(goesHomeSick ? "Krank nach Hause" : "Krank melden",
        () => sickDialog(goesHomeSick, goesHomeSick ? date : today())),
      outline("Urlaub eintragen", () => periodDialog(today()))),
    card(noteField(date, first.note),
      h("div", { class: "end" }, textButton("Zeiten bearbeiten", () => go(`#tag/${date}`)))),
    card(h("h2", {}, "Mehr oder weniger gearbeitet"),
      sumRow(formatMonth(month), calc.month(month, time, today()).balance),
      sumRow("Insgesamt", calc.total(time, today()))),
  );
}

function statusText(day, active, paused) {
  const since = (entry) => {
    const start = localDate(entry.start);
    return `${start === today() ? "" : `${weekdayShort(start)} `}${clock(entry.start)}`;
  };
  if (paused) return `Pause seit ${since(paused)}`;
  if (active) return `Arbeit seit ${since(active)}`;
  if (day.type === "SICK" && day.target > 0) return "Heute krank gemeldet";
  if (day.type === "VACATION" && day.target > 0) return "Heute Urlaub";
  if (day.work.length) return `Feierabend seit ${clock(Math.max(...day.work.map((e) => e.end)))}`;
  if (day.holiday) return day.holiday;
  return day.target === 0 ? "Heute frei" : "Noch nicht angefangen";
}

function remainingText(day, active, time) {
  if (!active) {
    if (!day.counted) return "";
    return day.credit > 0 ? `${duration(day.credit)} gutgeschrieben` : signed(day.balance);
  }
  if (day.balance >= 0) return signed(day.balance);
  const end = calc.reachedAt(day.target, time);
  return `noch ${duration(-day.balance)}${end ? `, fertig um ${clockShort(end)}` : ""}`;
}

function pauseText(day) {
  if (day.pauseSource === "AUTOMATIC") return `Automatische Pause: ${duration(day.pause)} abgezogen`;
  if (day.pauseSource === "RECORDED") return `Pause: ${duration(day.pause)}`;
  if (day.pauseSource === "MANUAL") return `Eigene Pause: ${duration(day.pause)}`;
  const planned = calc.scheduleFor(day.date).pause[weekday(day.date)];
  return day.running && planned > 0 ? `Pause von ${durationShort(planned)} wird später abgezogen` : "";
}

function finish(at) {
  const before = act(() => store.finish(at));
  if (before?.length) toast("Feierabend eingetragen", { label: "Rückgängig", run: () => act(() => store.restore(before)) });
}

function lateFinishDialog() {
  const active = activeWork(store.data);
  const time = now();
  // Vorgeschlagen wird der Zeitpunkt, zu dem das Soll erreicht war.
  const target = calc.day(active.date, time, active.date).target;
  const planned = target > 0 ? calc.reachedAt(target, time) : null;
  const fields = timeFields("Feierabend um", localTime(planned && planned < time ? planned : time));
  openDialog("Feierabend nachtragen", [
    h("p", {}, `Begonnen: ${formatDateMedium(localDate(active.start))}, ${clock(active.start)} Uhr`), fields.el,
  ], [CANCEL, {
    label: "Speichern",
    run: () => {
      if (!fields.time) return "Bitte eine gültige Uhrzeit eingeben.";
      const end = endAfter(active.start, fields.time);
      const error = validate({ ...active, end }, store.data, now());
      if (error) return error;
      finish(end);
    },
  }]);
}

function sickDialog(running, from) {
  let until = from;
  openDialog(running ? "Krank nach Hause" : "Krank melden", [
    h("p", {}, running
      ? "Die Erfassung wird jetzt beendet. Die Zeit bis zum heutigen Soll wird gutgeschrieben."
      : "Kranke Tage zählen mit ihrem vollen Soll, es entsteht kein Minus."),
    dateRow("Krank bis einschließlich", until, (date) => { until = date; }, { min: from }),
  ], [CANCEL, {
    label: "Krank melden",
    run: () => {
      act(() => {
        store.setType(from, until, "SICK", running);
        toast("Gute Besserung!");
      });
    },
  }]);
}

function periodDialog(initial) {
  let type = "VACATION";
  let from = initial;
  let to = initial;
  const options = [["VACATION", "Urlaub"], ["SICK", "Krank"], ["NORMAL", "Markierung entfernen"]];
  const chips = options.map(([value, label]) => h("button", {
    class: "chip", type: "button", onclick: () => { type = value; mark(); },
  }, label));
  const mark = () => chips.forEach((chip, i) => chip.setAttribute("aria-pressed", options[i][0] === type));
  mark();
  const fromRow = dateRow("Von", from, (date) => {
    from = date;
    if (to < date) toRow.set(to = date);
  });
  const toRow = dateRow("Bis einschließlich", to, (date) => {
    to = date;
    if (from > date) fromRow.set(from = date);
  });
  openDialog("Zeitraum eintragen", [h("div", { class: "chips" }, ...chips), h("div", {}, fromRow, toRow)], [
    CANCEL, { label: "Übernehmen", run: () => { act(() => store.setType(from, to, type)); } },
  ]);
}

// --- Monat ---

function monthView(month) {
  const time = now();
  const result = calc.month(month, time, today());
  const total = calc.total(time, today());
  const { workdays, workdaysCounted, sickDays, vacationDays } = result;
  const arrow = (offset, symbol, label) => h("a", {
    class: "icon-button button", href: `#monat/${addMonths(month, offset)}`, "aria-label": label,
  }, icon(symbol));
  const line = (label, seconds) => h("div", { class: "spread sum" }, h("span", {}, label), h("span", {}, duration(seconds)));
  const absences = [
    sickDays && `${sickDays} Krankheitstag${sickDays > 1 ? "e" : ""}`,
    vacationDays && `${vacationDays} Urlaubstag${vacationDays > 1 ? "e" : ""}`,
  ].filter(Boolean).join(", ");

  return h("div", { class: "view" },
    h("div", { class: "header month" },
      arrow(-1, "left", "Vorheriger Monat"),
      h("h1", {}, h("a", { href: "#monat", title: "Zum aktuellen Monat" }, formatMonth(month))),
      arrow(1, "right", "Nächster Monat"),
      h("button", {
        class: "icon-button", type: "button", "aria-label": "Als CSV für Excel exportieren",
        onclick: () => exportCsv(month, result, total),
      }, icon("share"))),
    card(
      h("h2", { class: "muted" }, workdays === workdaysCounted
        ? `${workdays} Arbeitstage` : `${workdaysCounted} von ${workdays} Arbeitstagen gezählt`),
      line("Soll", result.target),
      line("Gearbeitet", result.worked),
      result.credit > 0 && line("Gutgeschrieben (krank, Urlaub)", result.credit),
      absences && h("p", { class: "muted small" }, absences),
      h("hr", { class: "rule" }),
      sumRow(`Summe ${formatMonth(month)}`, result.balance),
      sumRow("Summe insgesamt", total)),
    outline("Urlaub oder Krankheit eintragen", () => periodDialog(month === monthOf(today()) ? today() : `${month}-01`)),
    h("div", { class: "days" }, ...result.days.map(dayRow)),
  );
}

function dayLabel(day) {
  if (day.holiday) return h("span", { class: "holiday" }, day.holiday);
  if (day.target === 0) return day.work.length ? null : h("span", { class: "muted" }, "Frei");
  if (day.type === "SICK") return h("span", { class: "sick" }, day.work.length ? "Krank nach Hause" : "Krank");
  if (day.type === "VACATION") return h("span", { class: "vacation" }, "Urlaub");
  return null;
}

function dayRow(day) {
  const quiet = (day.target === 0 && !day.work.length) || day.date < store.data.settings.trackingStart;
  const label = dayLabel(day);
  const worked = h("small");
  if (day.running) watch(() => { worked.textContent = `Gearbeitet ${duration(calc.day(day.date, now(), today()).worked)}`; });
  else worked.textContent = `Gearbeitet ${duration(day.worked)}`;
  const end = day.running ? "läuft" : day.work.length && clockShort(Math.max(...day.work.map((e) => e.end)));
  return h("a", {
    class: `day${quiet ? " quiet" : ""}${day.date === today() ? " today" : ""}`, href: `#tag/${day.date}`,
  },
  h("span", {}, h("b", {}, `${day.date.slice(8)}.`), h("small", {}, weekdayShort(day.date))),
  h("span", {},
    label && h("div", {}, label),
    day.work.length > 0 && h("div", {}, `${clockShort(day.work[0].start)} bis ${end}`),
    day.work.length > 0 && worked,
    !label && !day.work.length && h("div", { class: "muted" }, day.counted ? "Nichts eingetragen" : "Arbeitstag"),
    day.target > 0 && h("small", {}, `Soll ${durationShort(day.target)}`),
    day.note.trim() && h("small", { class: "note" }, day.note.trim())),
  day.counted && !quiet ? balance(day.balance, false) : h("span"));
}

async function exportCsv(month, result, total) {
  const file = new File([monthCsv(month, result, total)], csvName(month), { type: "text/csv" });
  // Auf dem Handy über „Teilen“, dort lässt sich die Datei auch in „Dateien“ sichern.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== "AbortError") toast("Teilen hat nicht geklappt.");
    }
    return;
  }
  const url = URL.createObjectURL(file);
  h("a", { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// --- Tag ---

function dayView(date) {
  const day = calc.day(date, now(), today());
  const { trackingStart } = store.data.settings;
  const update = (patch) => act(() => store.updateDay(date, patch));

  let hint = "";
  if (day.holiday) hint = `Feiertag: ${day.holiday}. Kein Soll.`;
  else if (day.target === 0) hint = "An diesem Wochentag arbeitest du nicht. Kein Soll.";
  else if (day.type === "SICK") hint = "Die Zeit bis zum Soll wird gutgeschrieben.";
  else if (day.type === "VACATION") hint = "Das volle Soll wird gutgeschrieben.";

  const entries = [...day.work, ...day.pauses].sort((a, b) => a.start - b.start || (a.kind === "WORK" ? -1 : 1));
  const entryRow = (entry) => {
    const length = h("small");
    const set = () => { length.textContent = duration((entry.end ?? Math.max(now(), entry.start)) - entry.start); };
    if (entry.end === null) watch(set);
    else set();
    return h("button", { class: "row", type: "button", onclick: () => entryDialog(date, entry.kind, entry) },
      h("span", {}, entry.kind === "WORK" ? "Arbeit" : "Pause", length),
      h("span", { class: "value" }, `${clock(entry.start)} – ${entry.end === null ? "läuft" : clock(entry.end)}`));
  };

  const pauseHints = {
    NONE: "Antippen, um eine eigene Pause festzulegen",
    AUTOMATIC: "Automatisch nach deinen Einstellungen",
    RECORDED: "Aus den gestoppten Pausen",
    MANUAL: "Für diesen Tag selbst festgelegt",
  };
  const own = store.data.days[date]?.pause ?? null;
  const editPause = () => durationDialog("Pause an diesem Tag", own ?? day.pause, (pause) => update({ pause }), {
    hint: "Gilt nur für diesen Tag und ersetzt automatische und gestoppte Pausen.",
    reset: own === null ? null : { label: "Zurücksetzen", run: () => { update({ pause: null }); } },
  });
  const worked = h("span");
  const pause = h("span");
  const measure = () => {
    const current = calc.day(date, now(), today());
    worked.textContent = duration(current.worked);
    pause.textContent = duration(current.pause);
  };
  if (day.running) watch(measure);
  else measure();

  return h("div", { class: "view" },
    h("div", { class: "header" }, back("#heute"), h("h1", {}, formatDateLong(date))),
    date < trackingStart && card(
      h("p", {}, `Dieser Tag liegt vor dem Beginn deiner Erfassung (${formatDate(trackingStart)}) und zählt nicht in die Summen.`),
      h("div", { class: "end" },
        textButton("Erfassung ab hier beginnen", () => act(() => store.saveSettings({ trackingStart: date }))))),
    card(h("h2", {}, "Art des Tages"),
      h("div", { class: "chips" }, ...[["NORMAL", "Normal"], ["VACATION", "Urlaub"], ["SICK", "Krank"]].map(([type, label]) =>
        h("button", {
          class: "chip", type: "button", id: `type-${type}`, "aria-pressed": String(day.type === type),
          onclick: () => update({ type }),
        }, label))),
      hint && h("p", { class: "muted small" }, hint)),
    card(h("h2", {}, "Zeiten"),
      entries.length ? entries.map(entryRow) : h("p", { class: "muted" }, "Noch keine Zeiten eingetragen."),
      h("div", {},
        textButton("Arbeit eintragen", () => entryDialog(date, "WORK", null), { disabled: date > today() }),
        day.work.length > 0 && textButton("Pause eintragen", () => entryDialog(date, "PAUSE", null)))),
    card(h("h2", {}, "Auswertung"),
      valueRow("Soll", duration(day.target)),
      valueRow("Abgezogene Pause", pause, { hint: pauseHints[day.pauseSource], onclick: editPause, id: "pause" }),
      valueRow("Gearbeitet", worked),
      day.credit > 0 && valueRow("Gutgeschrieben", duration(day.credit)),
      day.counted && h("div", { class: "row" }, h("b", {}, "Mehr oder weniger"), balance(day.balance))),
    card(noteField(date, day.note)),
  );
}

/** Arbeitszeit oder Pause eintragen und ändern. Bei laufenden Einträgen gibt es nur den Beginn. */
function entryDialog(date, kind, entry) {
  const running = entry !== null && entry.end === null;
  const start = timeFields("Beginn", entry && localTime(entry.start));
  const end = running ? null : timeFields("Ende", entry && localTime(entry.end));
  const name = kind === "WORK" ? "Arbeitszeit" : "Pause";
  openDialog(`${name} ${entry ? "ändern" : "eintragen"}`, [
    start.el,
    running ? h("p", {}, "Läuft noch.") : end.el,
    !running && h("p", { class: "muted small" }, "Liegt das Ende vor dem Beginn, zählt es zum nächsten Tag."),
  ].filter(Boolean), [
    ...(entry ? [{ label: "Löschen", danger: true, run: () => { act(() => store.deleteEntry(entry)); } }] : []),
    CANCEL,
    {
      label: "Speichern",
      run: () => {
        if (!start.time || (end && !end.time)) return "Bitte gültige Uhrzeiten eingeben.";
        const work = store.data.entries.filter((e) => e.kind === "WORK" && e.date === date);
        const from = kind === "PAUSE" ? pauseStart(date, start.time, work, now()) : toEpoch(date, start.time);
        const changed = { id: entry?.id, date, kind, start: from, end: end ? endAfter(from, end.time) : null };
        const error = validate(changed, store.data, now());
        if (error) return error;
        act(() => store.saveEntry(changed));
      },
    },
  ]);
}

// --- Einstellungen ---

/** Sieben Wochentage mit Schalter, Arbeitszeit und Pause. Zeichnet sich bei Änderungen selbst neu. */
function weekEditor(schedule) {
  const box = h("div");
  const draw = () => {
    const focused = document.activeElement?.id;
    const set = (day, work, pause) => {
      schedule.work[day] = work;
      schedule.pause[day] = pause;
      draw();
    };
    box.replaceChildren(...WEEKDAYS.map((name, day) => {
      const work = schedule.work[day];
      const pause = schedule.pause[day];
      return h("div", { class: "weekday" },
        switchRow(name, work > 0, (on) => {
          // Beim Einschalten die Zeiten eines anderen Arbeitstags übernehmen.
          const model = schedule.work.findIndex((seconds) => seconds > 0);
          if (!on) set(day, 0, 0);
          else set(day, schedule.work[model] ?? 8 * 3600, schedule.pause[model] ?? 1800);
        }, { id: `day-${day}` }),
        work > 0 && h("div", { class: "times" },
          textButton(`Arbeit ${durationShort(work)}`, () =>
            durationDialog(name, work, (value) => set(day, value, value ? pause : 0), { hint: "Arbeitszeit ohne Pause" })),
          textButton(`Pause ${durationShort(pause)}`, () =>
            durationDialog(name, pause, (value) => set(day, work, value), { hint: "Pause" }))));
    }), h("p", { class: "sum small" }, `Zusammen ${durationShort(schedule.work.reduce((a, b) => a + b))} Stunden pro Woche`));
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  };
  draw();
  return box;
}

function stateRow(settings, onpick) {
  const options = [["", "Nur bundesweite"], ...Object.entries(STATES)].map(([value, label]) => {
    const option = h("option", { value }, label);
    option.selected = value === (settings.state ?? "");
    return option;
  });
  const select = h("select", { id: "state", onchange: () => onpick(select.value || null) }, ...options);
  return h("label", { class: "row" },
    h("span", {}, "Bundesland", h("small", {}, "Für die gesetzlichen Feiertage")), select);
}

function startBalanceRow(settings, onsave) {
  const text = (seconds) => (seconds > 0 ? "+" : "") + durationShort(seconds);
  const value = h("span", {}, text(settings.startBalance));
  return valueRow("Überstunden zu Beginn", value, {
    hint: "Was du schon mitbringst", id: "start-balance",
    onclick: () => durationDialog("Überstunden zu Beginn", settings.startBalance, (seconds) => {
      settings.startBalance = seconds;
      value.textContent = text(seconds);
      onsave(seconds);
    }, { signed: true, max: 9999 * 3600 }),
  });
}

function installView() {
  return h("div", { class: "view" },
    h("h1", { class: "big" }, "Erst auf den Home-Bildschirm"),
    card(h("ol", { class: "steps" },
      h("li", {}, "Tippe in Safari auf „Teilen“, das Quadrat mit dem Pfeil nach oben."),
      h("li", {}, "Wähle „Zum Home-Bildschirm“ und dann „Hinzufügen“."),
      h("li", {}, "Öffne die Zeiterfassung ab jetzt über ihr neues Symbol."))),
    h("p", { class: "muted" },
      "So läuft sie auch ohne Internet, und deine Zeiten bleiben auf dem iPhone gespeichert. " +
      "Was du hier in Safari einträgst, erscheint nicht in der App auf dem Home-Bildschirm."),
    textButton("Trotzdem in Safari benutzen", () => { useBrowser = true; render(); }));
}

/** Einrichtung beim ersten Start: nur das, ohne das die Auswertung falsch wäre. */
function setupView() {
  const schedule = structuredClone(store.data.schedules[0]);
  const settings = structuredClone(store.data.settings);
  const replaces = schedule.validFrom;
  return h("div", { class: "view" },
    h("h1", { class: "big" }, "Wann arbeitest du?"),
    h("p", { class: "muted" }, "Trag deine Arbeitszeit ohne Pause ein. Alles lässt sich später in den Einstellungen " +
      "ändern und bleibt nur auf diesem Gerät."),
    card(weekEditor(schedule)),
    card(
      stateRow(settings, (state) => { settings.state = state; }),
      dateRow("Erfassung beginnt am", settings.trackingStart, (date) => { settings.trackingStart = date; },
        { hint: "Tage davor zählen nicht mit" }),
      startBalanceRow(settings, () => {})),
    h("button", {
      class: "main-button", type: "button",
      onclick: () => {
        act(() => {
          store.saveSchedule({ ...schedule, validFrom: settings.trackingStart }, replaces);
          store.saveSettings({ ...settings, setupDone: true });
        });
        scrollTo(0, 0);
        navigator.storage?.persist?.(); // bittet den Browser, die Daten nicht von selbst zu löschen
      },
    }, "Fertig"));
}

function describeDays(schedule) {
  const days = WEEKDAYS.map((_, i) => i).filter((i) => schedule.work[i] > 0);
  if (!days.length) return "Keine Arbeitstage";
  const short = days.map((i) => WEEKDAYS[i].slice(0, 2));
  const connected = days.length > 2 && days.at(-1) - days[0] === days.length - 1;
  return connected ? `${short[0]}–${short.at(-1)}` : short.join(", ");
}

function settingsView() {
  const { schedules } = store.data;
  const settings = structuredClone(store.data.settings);
  const save = (patch) => act(() => store.saveSettings(patch));
  const regional = Object.entries(REGIONAL).filter(([, { state }]) => state === settings.state);
  return h("div", { class: "view" },
    h("h1", {}, "Einstellungen"),
    h("h2", { class: "section" }, "Arbeitszeiten"),
    card(
      [...schedules].reverse().map((schedule) => valueRow(
        `Ab ${formatDate(schedule.validFrom)}`,
        `${durationShort(schedule.work.reduce((a, b) => a + b))} Std./Woche`,
        { hint: describeDays(schedule), onclick: () => go(`#zeiten/${schedule.validFrom}`) })),
      textButton("Neue Arbeitszeiten ab einem Datum", () => go("#zeiten/neu")),
      valueRow("Pause abziehen ab", durationShort(settings.pauseThreshold), {
        hint: "Erst nach so viel Arbeit wird die Pause automatisch abgezogen", id: "threshold",
        onclick: () => durationDialog("Pause abziehen ab", settings.pauseThreshold,
          (pauseThreshold) => save({ pauseThreshold }),
          { hint: "Arbeitest du an einem Tag kürzer, wird keine Pause abgezogen." }),
      })),
    h("h2", { class: "section" }, "Feiertage"),
    card(stateRow(settings, (state) => save({ state })),
      regional.map(([key, { label }]) => switchRow(label, settings.regional.includes(key), (on) => save({
        regional: on ? [...settings.regional, key] : settings.regional.filter((other) => other !== key),
      }), { hint: "Gilt nur in Teilen des Bundeslands", id: key }))),
    h("h2", { class: "section" }, "Summe insgesamt"),
    card(
      // Ohne Neuzeichnen, sonst schlösse sich die Datumsauswahl des iPhones beim Blättern.
      dateRow("Erfassung beginnt am", settings.trackingStart, (trackingStart) => quietly(() => store.saveSettings({ trackingStart })),
        { hint: "Tage davor zählen nicht mit" }),
      startBalanceRow(settings, (startBalance) => save({ startBalance }))),
    h("p", { class: "muted small" }, "Alle Daten liegen nur auf diesem Gerät. Löschst du die App vom Home-Bildschirm " +
      "oder die Website-Daten im Browser, sind sie weg."),
  );
}

function scheduleView(argument) {
  const existing = store.data.schedules.find((s) => s.validFrom === argument) ?? null;
  const schedule = structuredClone(existing ?? { ...store.data.schedules.at(-1), validFrom: today() });
  const replaces = existing?.validFrom ?? null;
  const taken = h("p", { class: "error" }, "Ab diesem Datum gibt es schon Arbeitszeiten. Sie werden ersetzt.");
  const check = () => {
    taken.hidden = !store.data.schedules.some((s) => s.validFrom === schedule.validFrom && s.validFrom !== replaces);
  };
  check();
  const close = (change) => {
    act(change);
    leave("#einstellungen");
  };
  return h("div", { class: "view" },
    h("div", { class: "header" }, back("#einstellungen"),
      h("h1", {}, existing ? "Arbeitszeiten ändern" : "Neue Arbeitszeiten")),
    card(dateRow("Gültig ab", schedule.validFrom, (date) => { schedule.validFrom = date; check(); },
      { hint: "Tage davor bleiben, wie sie sind" }), taken),
    card(weekEditor(schedule)),
    h("button", {
      class: "main-button", type: "button", onclick: () => close(() => store.saveSchedule(schedule, replaces)),
    }, "Speichern"),
    existing && store.data.schedules.length > 1 && textButton("Diese Arbeitszeiten löschen",
      () => close(() => store.deleteSchedule(replaces)), { class: "text-button danger" }));
}

// --- Start ---

function tick() {
  if (document.hidden) return;
  // Neuer Tag oder vergessener Feierabend: neu aufbauen, aber niemandem die Eingabe wegnehmen.
  const busy = document.querySelector("dialog") || document.activeElement?.matches("input, textarea, select");
  if (store.data.settings.setupDone && state() !== shownState && !busy) render();
  else live.forEach((update) => update());
}

function start() {
  try {
    store = new Store(localStorage);
  } catch (error) {
    console.error(error);
    main.replaceChildren(h("p", {}, "Die gespeicherten Daten konnten nicht gelesen werden. Im privaten Modus " +
      "funktioniert die App nicht. Bitte nichts löschen, die Daten sind noch da."));
    return;
  }
  shownHash = location.hash;
  render();
  addEventListener("hashchange", navigate);
  addEventListener("storage", (event) => {
    if (event.key === KEY) {
      store.reload();
      render();
    }
  });
  document.addEventListener("visibilitychange", tick);
  const next = () => setTimeout(() => { tick(); next(); }, 1000 - (Date.now() % 1000));
  next();
  navigator.serviceWorker?.register("sw.js").catch((error) => console.error(error));
}

start();
