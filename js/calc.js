// Gleiche Regeln wie in der Android-App (domain/Calc.kt). Änderungen bitte an beiden Stellen machen.
import { addDays, daysOfMonth, localDate, toEpoch, weekday } from "./dates.js";
import { holidaysOf } from "./holidays.js";

const HOUR = 3600;
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);

export const activeWork = (data) => data.entries.find((e) => e.kind === "WORK" && e.end === null) ?? null;
export const activePause = (data) => data.entries.find((e) => e.kind === "PAUSE" && e.end === null) ?? null;

const span = (entry, now) => ({ start: entry.start, end: Math.max(entry.start, entry.end ?? now) });
const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

function merge(spans) {
  const result = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else result.push({ ...s });
  }
  return result;
}

export class Calc {
  #byDate = new Map();
  #holidays = new Map();

  constructor(data) {
    this.data = data;
    for (const entry of data.entries) {
      if (!this.#byDate.has(entry.date)) this.#byDate.set(entry.date, []);
      this.#byDate.get(entry.date).push(entry);
    }
  }

  holiday(date) {
    const year = Number(date.slice(0, 4));
    if (!this.#holidays.has(year)) {
      const { state, regional } = this.data.settings;
      this.#holidays.set(year, holidaysOf(year, state, regional));
    }
    return this.#holidays.get(year).get(date) ?? null;
  }

  scheduleFor(date) {
    return this.data.schedules.findLast((s) => s.validFrom <= date) ?? this.data.schedules[0];
  }

  day(date, now, today) {
    return this.#day(date, this.#byDate.get(date) ?? [], now, today);
  }

  #day(date, entries, now, today) {
    const info = this.data.days[date] ?? {};
    const type = info.type ?? "NORMAL";
    const schedule = this.scheduleFor(date);
    const holiday = this.holiday(date);
    const target = holiday ? 0 : schedule.work[weekday(date)];
    const work = entries.filter((e) => e.kind === "WORK").sort((a, b) => a.start - b.start);
    const pauses = entries.filter((e) => e.kind === "PAUSE").sort((a, b) => a.start - b.start);
    const spans = merge(work.map((e) => span(e, now)));
    const gross = sum(spans, (s) => s.end - s.start);

    const [pause, pauseSource] = this.#pause(
      date, schedule, info, spans, merge(pauses.map((e) => span(e, now))), gross,
    );
    const worked = gross - pause;
    let credit = 0;
    // Der Rest bis zum Soll wird gutgeschrieben, das gilt auch für den ganzen Tag.
    if (type === "SICK") credit = Math.max(0, target - worked);
    // Wer im Urlaub trotzdem arbeitet, bekommt die Zeit als Plus.
    if (type === "VACATION") credit = target;

    const running = work.some((e) => e.end === null);
    let counted = true;
    if (date < this.data.settings.trackingStart || date > today || running) counted = false;
    // Heute zählt erst mit, wenn etwas eingetragen ist, sonst stünde morgens ein volles Minus da.
    else if (date === today) counted = work.length > 0 || type !== "NORMAL";

    return {
      date, type, note: info.note ?? "", holiday, target, pause, pauseSource, worked, credit,
      balance: worked + credit - target, running, counted, work, pauses,
    };
  }

  #pause(date, schedule, info, work, pauses, gross) {
    if (gross === 0) return [0, "NONE"];
    if (info.pause != null) return [Math.min(info.pause, gross), "MANUAL"];

    const recorded = sum(work, (w) => sum(pauses, (p) => overlap(w, p)));
    if (recorded > 0) return [recorded, "RECORDED"];

    // Lücken zwischen zwei Arbeitsblöcken waren bereits Pause und werden angerechnet.
    const gaps = work.at(-1).end - work[0].start - gross;
    const planned = Math.max(0, schedule.pause[weekday(date)] - gaps);
    // Erst nach der Schwelle abziehen, und nie so viel, dass man unter die Schwelle rutscht.
    const threshold = Math.min(this.data.settings.pauseThreshold, schedule.work[weekday(date)]);
    const pause = Math.min(Math.max(gross - threshold, 0), planned);
    return [pause, pause > 0 ? "AUTOMATIC" : "NONE"];
  }

  month(month, now, today) {
    const days = daysOfMonth(month).map((date) => this.day(date, now, today));
    const counted = days.filter((d) => d.counted);
    const workdays = days.filter((d) => d.target > 0 && d.date >= this.data.settings.trackingStart);
    return {
      days,
      target: sum(counted, (d) => d.target),
      worked: sum(counted, (d) => d.worked),
      credit: sum(counted, (d) => d.credit),
      balance: sum(counted, (d) => d.balance),
      workdaysCounted: workdays.filter((d) => d.counted).length,
      workdays: workdays.length,
      sickDays: workdays.filter((d) => d.type === "SICK").length,
      vacationDays: workdays.filter((d) => d.type === "VACATION").length,
    };
  }

  /** Saldo aller Tage seit Beginn der Erfassung einschließlich des Startwerts. */
  total(now, today) {
    let total = this.data.settings.startBalance;
    for (let date = this.data.settings.trackingStart; date <= today; date = addDays(date, 1)) {
      const day = this.day(date, now, today);
      if (day.counted) total += day.balance;
    }
    return total;
  }

  /** Zeitpunkt, zu dem am laufenden Tag `goal` Sekunden gearbeitet sind, wenn ohne weitere Pause gearbeitet wird. */
  reachedAt(goal, now) {
    const active = activeWork(this.data);
    if (!active) return null;
    const entries = this.#byDate.get(active.date).map((e) =>
      e.kind === "PAUSE" && e.end === null ? { ...e, end: Math.max(e.start, now) } : e);
    const workedAt = (time) => this.#day(active.date, entries, time, active.date).worked;
    let low = active.start;
    let high = now + 48 * HOUR;
    if (workedAt(high) < goal) return null;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (workedAt(mid) >= goal) high = mid;
      else low = mid + 1;
    }
    return low;
  }

  /** Länger als Soll plus Pause plus vier Stunden: Da wurde der Feierabend wohl vergessen. */
  looksForgotten(now) {
    const active = activeWork(this.data);
    if (!active) return false;
    const schedule = this.scheduleFor(active.date);
    const day = weekday(active.date);
    return now - active.start > (schedule.work[day] || 8 * HOUR) + schedule.pause[day] + 4 * HOUR;
  }
}

/** Das erste `time`, das nach `start` liegt, also notfalls am Folgetag. */
export function endAfter(start, time) {
  const date = localDate(start);
  const sameDay = toEpoch(date, time);
  return sameDay > start ? sameDay : toEpoch(addDays(date, 1), time);
}

/** Beginn einer Pause. Bei Nachtarbeit kann sie nach Mitternacht liegen. */
export function pauseStart(date, time, work, now) {
  const inside = (t) => work.some((e) => t >= e.start && t < (e.end ?? now));
  const sameDay = toEpoch(date, time);
  const nextDay = toEpoch(addDays(date, 1), time);
  return !inside(sameDay) && inside(nextDay) ? nextDay : sameDay;
}

/** Gibt eine Meldung zurück, wenn der Eintrag so nicht gespeichert werden kann, sonst null. */
export function validate(entry, data, now) {
  const end = entry.end ?? now;
  if (entry.start > now || end > now) return "Die Zeit liegt in der Zukunft.";
  if (entry.end !== null && entry.end <= entry.start) return "Das Ende muss nach dem Beginn liegen.";
  if (entry.end !== null && entry.end - entry.start > 24 * HOUR) return "Mehr als 24 Stunden am Stück gehen nicht.";
  const others = data.entries.filter((e) => e.id !== entry.id && e.kind === entry.kind);
  if (others.some((e) => entry.start < (e.end ?? now) && e.start < end)) {
    return "Das überschneidet sich mit einer anderen Zeit.";
  }
  if (entry.kind === "PAUSE") {
    const work = data.entries.filter((e) => e.kind === "WORK" && e.date === entry.date);
    if (!work.some((e) => entry.start >= e.start && end <= (e.end ?? now))) {
      return "Die Pause muss innerhalb der Arbeitszeit liegen.";
    }
  }
  return null;
}
