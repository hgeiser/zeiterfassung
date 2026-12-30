// Einzige Stelle, die Daten liest und schreibt. Alles liegt als ein JSON-Text im Speicher des Browsers.
import { activePause, activeWork } from "./calc.js";
import { addDays, localDate, now as currentTime } from "./dates.js";

export const KEY = "zeiterfassung";
const HOUR = 3600;

export function emptyData(today) {
  return {
    version: 1,
    nextId: 1,
    entries: [],
    days: {},
    schedules: [{
      validFrom: today,
      work: [0, 1, 2, 3, 4, 5, 6].map((day) => (day < 5 ? 8 * HOUR : 0)),
      pause: [0, 1, 2, 3, 4, 5, 6].map((day) => (day < 5 ? HOUR / 2 : 0)),
    }],
    settings: {
      setupDone: false,
      state: null,
      regional: ["ASSUMPTION_BY"],
      trackingStart: today,
      startBalance: 0,
      pauseThreshold: 6 * HOUR,
    },
  };
}

export class Store {
  constructor(storage) {
    this.storage = storage;
    this.reload();
  }

  /** Liest neu ein, etwa wenn die App in einem zweiten Tab geändert wurde. */
  reload() {
    const text = this.storage.getItem(KEY);
    this.data = text ? JSON.parse(text) : emptyData(localDate(currentTime()));
  }

  /** Erst speichern, dann übernehmen: Schlägt das Speichern fehl, bleibt der alte Stand gültig. */
  #change(edit) {
    const next = structuredClone(this.data);
    edit(next);
    next.entries.sort((a, b) => a.start - b.start);
    next.schedules.sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
    this.storage.setItem(KEY, JSON.stringify(next));
    this.data = next;
  }

  // --- Stempeln ---

  start(now = currentTime()) {
    if (activeWork(this.data)) return;
    this.#change((d) => insert(d, { date: localDate(now), kind: "WORK", start: now, end: null }));
  }

  pause(now = currentTime()) {
    const work = activeWork(this.data);
    if (!work || activePause(this.data)) return;
    this.#change((d) => insert(d, { date: work.date, kind: "PAUSE", start: now, end: null }));
  }

  resume(now = currentTime()) {
    if (activePause(this.data)) this.#change((d) => endPause(d, now));
  }

  /** Beendet die laufende Arbeit und gibt die Einträge des Tages für „Rückgängig“ zurück. */
  finish(at = currentTime()) {
    const work = activeWork(this.data);
    if (!work) return [];
    const before = this.data.entries.filter((e) => e.date === work.date);
    this.#change((d) => finishWork(d, at));
    return before;
  }

  restore(entries) {
    if (activeWork(this.data)) return;
    const ids = new Set(entries.map((e) => e.id));
    this.#change((d) => {
      d.entries = [...d.entries.filter((e) => !ids.has(e.id)), ...entries];
    });
  }

  // --- Tage ---

  /** Markiert alle Tage von `from` bis `to`. Läuft noch Arbeit, kann sie dabei beendet werden. */
  setType(from, to, type, finishRunning = false) {
    this.#change((d) => {
      if (finishRunning) finishWork(d, currentTime());
      for (let date = from; date <= to; date = addDays(date, 1)) editDay(d, date, { type });
    });
  }

  updateDay(date, patch) {
    this.#change((d) => editDay(d, date, patch));
  }

  saveEntry(entry) {
    this.#change((d) => {
      if (entry.id) d.entries = d.entries.map((e) => (e.id === entry.id ? entry : e));
      else insert(d, entry);
      if (entry.kind === "WORK") dropLoosePauses(d, entry.date);
    });
  }

  deleteEntry(entry) {
    this.#change((d) => {
      d.entries = d.entries.filter((e) => e.id !== entry.id);
      if (entry.kind === "WORK") dropLoosePauses(d, entry.date);
    });
  }

  // --- Einstellungen ---

  /** Ersetzt die Arbeitszeiten, die ab `replaces` galten; null fügt neue hinzu. */
  saveSchedule(schedule, replaces) {
    this.#change((d) => {
      d.schedules = d.schedules.filter((s) => s.validFrom !== replaces && s.validFrom !== schedule.validFrom);
      d.schedules.push(schedule);
    });
  }

  deleteSchedule(validFrom) {
    if (this.data.schedules.length < 2) return;
    this.#change((d) => {
      d.schedules = d.schedules.filter((s) => s.validFrom !== validFrom);
    });
  }

  saveSettings(patch) {
    this.#change((d) => Object.assign(d.settings, patch));
  }
}

function insert(data, entry) {
  data.entries.push({ ...entry, id: data.nextId++ });
}

function finishWork(data, at) {
  const work = activeWork(data);
  if (!work) return;
  const end = Math.max(at, work.start + 1);
  endPause(data, end);
  work.end = end;
  dropLoosePauses(data, work.date);
}

function endPause(data, at) {
  const pause = activePause(data);
  if (!pause) return;
  if (at > pause.start) pause.end = at;
  else data.entries = data.entries.filter((e) => e !== pause);
}

/** Pausen außerhalb jeder Arbeitszeit, etwa nach dem Kürzen oder Löschen eines Blocks. */
function dropLoosePauses(data, date) {
  const work = data.entries.filter((e) => e.kind === "WORK" && e.date === date);
  data.entries = data.entries.filter((e) =>
    e.kind !== "PAUSE" || e.date !== date ||
    work.some((w) => (w.end === null || w.end > e.start) && (e.end === null || e.end > w.start)));
}

function editDay(data, date, patch) {
  const day = { type: "NORMAL", note: "", pause: null, ...data.days[date], ...patch };
  if (day.type === "NORMAL" && day.note === "" && day.pause === null) delete data.days[date];
  else data.days[date] = day;
}
