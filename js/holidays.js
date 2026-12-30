import { addDays, isoDate, weekday } from "./dates.js";

export const STATES = {
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BB: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
};

/** Feiertage, die nur in einem Teil des Bundeslands gelten und deshalb einzeln wählbar sind. */
export const REGIONAL = {
  ASSUMPTION_BY: { state: "BY", label: "Mariä Himmelfahrt (15. August)" },
  PEACE_AUGSBURG: { state: "BY", label: "Augsburger Friedensfest (8. August)" },
  CORPUS_CHRISTI_SN: { state: "SN", label: "Fronleichnam" },
  CORPUS_CHRISTI_TH: { state: "TH", label: "Fronleichnam" },
};

export function easter(year) {
  const div = (a, b) => Math.floor(a / b);
  const a = year % 19;
  const b = div(year, 100);
  const c = year % 100;
  const d = div(b, 4);
  const e = b % 4;
  const f = div(b + 8, 25);
  const g = div(b - f + 1, 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = div(c, 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = div(a + 11 * h + 22 * l, 451);
  const n = h + l - 7 * m + 114;
  return isoDate(year, div(n, 31), (n % 31) + 1);
}

/** Map von Tag auf Name. `state` ist null, wenn nur bundesweite Feiertage gelten sollen. */
export function holidaysOf(year, state, regional) {
  const sunday = easter(year);
  const days = new Map();
  const fixed = (month, day, name) => days.set(isoDate(year, month, day), name);
  const moving = (offset, name) => days.set(addDays(sunday, offset), name);
  const among = (...states) => states.includes(state);
  const chosen = (key) => REGIONAL[key].state === state && regional.includes(key);

  fixed(1, 1, "Neujahr");
  moving(-2, "Karfreitag");
  moving(1, "Ostermontag");
  moving(39, "Christi Himmelfahrt");
  moving(50, "Pfingstmontag");
  fixed(5, 1, "Tag der Arbeit");
  fixed(10, 3, "Tag der Deutschen Einheit");
  fixed(12, 25, "1. Weihnachtstag");
  fixed(12, 26, "2. Weihnachtstag");

  if (among("BW", "BY", "ST")) fixed(1, 6, "Heilige Drei Könige");
  if ((among("BE") && year >= 2019) || (among("MV") && year >= 2023)) fixed(3, 8, "Internationaler Frauentag");
  if (among("BB")) {
    moving(0, "Ostersonntag");
    moving(49, "Pfingstsonntag");
  }
  if (among("BW", "BY", "HE", "NW", "RP", "SL") || chosen("CORPUS_CHRISTI_SN") || chosen("CORPUS_CHRISTI_TH")) {
    moving(60, "Fronleichnam");
  }
  if (chosen("PEACE_AUGSBURG")) fixed(8, 8, "Augsburger Friedensfest");
  if (among("SL") || chosen("ASSUMPTION_BY")) fixed(8, 15, "Mariä Himmelfahrt");
  if (among("TH") && year >= 2019) fixed(9, 20, "Weltkindertag");
  if (among("BB", "MV", "SN", "ST", "TH") || (among("HB", "HH", "NI", "SH") && year >= 2018)) {
    fixed(10, 31, "Reformationstag");
  }
  if (among("BW", "BY", "NW", "RP", "SL")) fixed(11, 1, "Allerheiligen");
  if (among("SN")) {
    // Der Mittwoch vor dem 23. November
    let day = isoDate(year, 11, 22);
    while (weekday(day) !== 2) day = addDays(day, -1);
    days.set(day, "Buß- und Bettag");
  }
  // Einmalige Feiertage in Berlin
  if (among("BE") && year === 2025) fixed(5, 8, "80. Jahrestag der Befreiung");
  if (among("BE") && year === 2028) fixed(6, 17, "75. Jahrestag des 17. Juni 1953");
  return days;
}
