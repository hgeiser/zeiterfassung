// CSV, wie es ein deutsches Excel direkt öffnet: Semikolon, Dezimalkomma, UTF-8 mit BOM.
import { clock, duration, formatDate, formatMonth, weekdayShort } from "./dates.js";

const HEADER = [
  "Datum", "Tag", "Art", "Beginn", "Ende", "Zeiten", "Pause", "Gearbeitet",
  "Soll (Std.)", "Gearbeitet (Std.)", "Gutschrift (Std.)", "Mehr/Weniger (Std.)", "Notiz",
];

export const csvName = (month) => `Zeiterfassung_${month}.csv`;

export function monthCsv(month, result, total) {
  const rows = [HEADER];
  for (const day of result.days) {
    const finished = day.work.filter((e) => e.end !== null);
    const counted = (seconds) => (day.counted ? hours(seconds) : "");
    rows.push([
      formatDate(day.date),
      weekdayShort(day.date),
      kind(day),
      day.work.length ? clock(day.work[0].start) : "",
      day.running ? "läuft" : finished.length ? clock(finished.at(-1).end) : "",
      finished.map((e) => `${clock(e.start)}-${clock(e.end)}`).join(", "),
      day.pause > 0 ? duration(day.pause) : "",
      day.work.length && !day.running ? duration(day.worked) : "",
      counted(day.target), counted(day.worked), counted(day.credit), counted(day.balance),
      day.note,
    ]);
  }
  rows.push([
    `Summe ${formatMonth(month)}`, "", "", "", "", "", "", duration(result.worked),
    hours(result.target), hours(result.worked), hours(result.credit), hours(result.balance), "",
  ]);
  rows.push(["Summe insgesamt", "", "", "", "", "", "", "", "", "", "", hours(total), ""]);
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";") + "\r\n").join("");
}

function kind(day) {
  if (day.holiday) return day.holiday;
  if (day.target === 0) return day.work.length ? "Arbeit" : "Frei";
  if (day.type === "VACATION") return "Urlaub";
  if (day.type === "SICK") return day.work.length ? "Arbeit, dann krank" : "Krank";
  return "Arbeitstag";
}

const hours = (seconds) => (seconds / 3600).toFixed(4).replace(".", ",");

function cell(value) {
  // Sonst würde Excel Notizen, die mit einem dieser Zeichen beginnen, als Formel lesen.
  const isNumber = /^-?[0-9]+,[0-9]+$/.test(value);
  const safe = !isNumber && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
