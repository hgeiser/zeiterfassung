// Tage sind Texte wie "2026-12-30", Zeitpunkte Unix-Sekunden, Uhrzeiten [Stunde, Minute, Sekunde].

export const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const MONTHS = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

const two = (n) => String(n).padStart(2, "0");
const parts = (date) => date.split("-").map(Number);

export const now = () => Math.floor(Date.now() / 1000);
export const isoDate = (year, month, day) => `${String(year).padStart(4, "0")}-${two(month)}-${two(day)}`;

export function addDays(date, days) {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Montag bis 6 = Sonntag */
export function weekday(date) {
  const [y, m, d] = parts(date);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export const monthOf = (date) => date.slice(0, 7);

export function addMonths(month, count) {
  const [y, m] = parts(month);
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 7);
}

export function daysOfMonth(month) {
  const [y, m] = parts(month);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length }, (_, i) => isoDate(y, m, i + 1));
}

export function toEpoch(date, [hour, minute, second]) {
  const [y, m, d] = parts(date);
  return Math.floor(new Date(y, m - 1, d, hour, minute, second).getTime() / 1000);
}

export function localDate(epoch) {
  const t = new Date(epoch * 1000);
  return isoDate(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

export function localTime(epoch) {
  const t = new Date(epoch * 1000);
  return [t.getHours(), t.getMinutes(), t.getSeconds()];
}

// --- Anzeige ---

export const clock = (epoch) => localTime(epoch).map(two).join(":");
export const clockShort = (epoch) => localTime(epoch).slice(0, 2).map(two).join(":");
export const formatDate = (date) => date.split("-").reverse().join(".");
export const weekdayShort = (date) => WEEKDAYS[weekday(date)].slice(0, 2);

export function formatDateMedium(date) {
  const [, m, d] = parts(date);
  return `${WEEKDAYS[weekday(date)]}, ${d}. ${MONTHS[m - 1]}`;
}

export const formatDateLong = (date) => `${formatDateMedium(date)} ${parts(date)[0]}`;

export function formatMonth(month) {
  const [y, m] = parts(month);
  return `${MONTHS[m - 1]} ${y}`;
}

/** 8:03:11 */
export function duration(seconds) {
  const s = Math.abs(seconds);
  return `${seconds < 0 ? "−" : ""}${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** 8:30, für eingestellte Zeiten ohne Sekunden */
export const durationShort = (seconds) => duration(seconds).slice(0, -3);

/** +0:15:00 oder −1:20:00 */
export const signed = (seconds) => (seconds > 0 ? "+" : "") + duration(seconds);
