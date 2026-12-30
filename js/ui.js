// Kleine Bausteine für die Oberfläche. Texte werden immer als Text eingesetzt, nie als HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (name.startsWith("on")) el.addEventListener(name.slice(2), value);
    else if (name === "class") el.className = value;
    else el.setAttribute(name, value === true ? "" : value);
  }
  el.append(...children.flat().filter((child) => child != null && child !== false));
  return el;
}

const PATHS = {
  play: "M8,5v14l11,-7z",
  stop: "M6,6h12v12H6z",
  left: "M15.41,7.41L14,6l-6,6 6,6 1.41,-1.41L10.83,12z",
  right: "M10,6L8.59,7.41 13.17,12l-4.58,4.59L10,18l6,-6z",
  back: "M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z",
  share: "M18,16.08c-0.76,0 -1.44,0.3 -1.96,0.77L8.91,12.7c0.05,-0.23 0.09,-0.46 0.09,-0.7s-0.04,-0.47 -0.09,-0.7l7.05,-4.11c0.54,0.5 1.25,0.81 2.04,0.81 1.66,0 3,-1.34 3,-3s-1.34,-3 -3,-3 -3,1.34 -3,3c0,0.24 0.04,0.47 0.09,0.7L8.04,9.81C7.5,9.31 6.79,9 6,9c-1.66,0 -3,1.34 -3,3s1.34,3 3,3c0.79,0 1.5,-0.31 2.04,-0.81l7.12,4.16c-0.05,0.21 -0.08,0.43 -0.08,0.65 0,1.61 1.31,2.92 2.92,2.92 1.61,0 2.92,-1.31 2.92,-2.92s-1.31,-2.92 -2.92,-2.92z",
  calendar: "M19,3h-1V1h-2v2H8V1H6v2H5c-1.11,0 -1.99,0.9 -1.99,2L3,19c0,1.1 0.89,2 2,2h14c1.1,0 2,-0.9 2,-2V5c0,-1.1 -0.9,-2 -2,-2zM19,19H5V8h14v11zM7,10h5v5H7z",
  clock: "M11.99,2C6.47,2 2,6.48 2,12s4.47,10 9.99,10C17.52,22 22,17.52 22,12S17.52,2 11.99,2zM12,20c-4.42,0 -8,-3.58 -8,-8s3.58,-8 8,-8 8,3.58 8,8 -3.58,8 -8,8zM12.5,7H11v6l5.25,3.15 0.75,-1.23 -4.5,-2.67z",
  tune: "M3,17v2h6v-2H3zM3,5v2h10V5H3zM13,21v-2h8v-2h-8v-2h-2v6h2zM7,9v2H3v2h4v2h2V9H7zM21,13v-2H11v2h10zM15,9h2V7h4V5h-4V3h-2v6z",
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

export const card = (...children) => h("section", { class: "card" }, ...children);

/** Zeile mit Beschriftung links und Wert rechts, auf Wunsch antippbar. */
export function valueRow(label, value, { hint, onclick, id } = {}) {
  return h(
    onclick ? "button" : "div", { class: "row", type: onclick && "button", onclick, id },
    h("span", {}, label, hint && h("small", {}, hint)),
    h("span", { class: "value" }, value),
  );
}

export function switchRow(label, checked, onchange, { hint, id } = {}) {
  const input = h("input", { type: "checkbox", role: "switch", id, onchange: () => onchange(input.checked) });
  input.checked = checked;
  return h("label", { class: "row" }, h("span", {}, label, hint && h("small", {}, hint)), input);
}

/** Datumsauswahl des Systems. Ein geleertes Feld springt auf den letzten gültigen Tag zurück. */
export function dateRow(label, value, onpick, { hint, min } = {}) {
  let last = value;
  const input = h("input", {
    type: "date", value, min,
    onchange: () => {
      if (!input.value || (min && input.value < min)) return;
      last = input.value;
      onpick(last);
    },
    onblur: () => { input.value = last; },
  });
  const row = h("label", { class: "row" }, h("span", {}, label, hint && h("small", {}, hint)), input);
  row.set = (date) => { last = input.value = date; };
  return row;
}

/** Zahlenfeld: markiert beim Antippen alles und springt nach der letzten Ziffer weiter. */
function numberField(label, value, digits) {
  const input = h("input", {
    type: "text", inputmode: "numeric", autocomplete: "off", value, maxlength: digits,
    onfocus: () => setTimeout(() => input.select()),
    oninput: () => {
      input.value = input.value.replace(/\D/g, "");
      if (input.value.length === digits) {
        const fields = [...input.form.querySelectorAll('input[inputmode="numeric"]')];
        fields[fields.indexOf(input) + 1]?.focus();
      }
    },
  });
  return { input, el: h("label", { class: "field" }, h("span", {}, label), input), get number() { return Number(input.value); } };
}

/** Uhrzeit mit Sekunden; die Auswahl des iPhones kennt keine Sekunden. */
export function timeFields(title, time) {
  const two = (n) => (time ? String(n).padStart(2, "0") : "");
  const [hour, minute, second] = [["Std.", 0], ["Min.", 1], ["Sek.", 2]]
    .map(([label, i]) => numberField(label, two(time?.[i]), 2));
  return {
    el: h("div", { role: "group", "aria-label": title }, h("h2", { class: "small" }, title),
      h("div", { class: "numbers" }, hour.el, minute.el, second.el)),
    /** null, wenn keine gültige Uhrzeit eingetragen ist */
    get time() {
      if (hour.input.value === "" || hour.number > 23 || minute.number > 59 || second.number > 59) return null;
      return [hour.number, minute.number, second.number];
    },
  };
}

/**
 * Dialog mit Knöpfen. Gibt `run` eines Knopfs einen Text zurück, erscheint er als Fehler
 * und der Dialog bleibt offen. Enter löst den letzten Knopf aus.
 */
export function openDialog(title, body, actions) {
  const error = h("p", { class: "error", role: "alert", hidden: true });
  const trigger = (action) => {
    const message = action.run?.();
    if (message) {
      error.textContent = message;
      error.hidden = false;
    } else {
      dialog.close();
    }
  };
  const buttons = actions.map((action, i) => h("button", {
    class: `text-button${action.danger ? " danger" : ""}`,
    type: i === actions.length - 1 ? "submit" : "button",
    onclick: (event) => { event.preventDefault(); trigger(action); },
  }, action.label));
  const dialog = h("dialog", { "aria-label": title, onclose: () => dialog.remove() },
    h("form", { onsubmit: (event) => event.preventDefault() },
      h("h2", { tabindex: "-1", autofocus: true }, title), ...body, error, h("div", { class: "actions" }, ...buttons)));
  document.body.append(dialog);
  dialog.showModal();
}

const CANCEL = { label: "Abbrechen" };

/** Stunden und Minuten, auf Wunsch mit Vorzeichen (für den Überstunden-Startwert). */
export function durationDialog(title, seconds, onsave, { hint, signed = false, max = 24 * 3600, reset } = {}) {
  const value = Math.abs(seconds);
  const hours = numberField("Stunden", String(Math.floor(value / 3600)), signed ? 4 : 2);
  const minutes = numberField("Minuten", String(Math.floor(value / 60) % 60).padStart(2, "0"), 2);
  let negative = seconds < 0;
  const chips = [["Plus", false], ["Minus", true]].map(([label, minus]) => h("button", {
    class: "chip", type: "button",
    onclick: () => { negative = minus; mark(); },
  }, label));
  const mark = () => chips.forEach((chip, i) => chip.setAttribute("aria-pressed", negative === (i === 1)));
  mark();
  openDialog(title, [
    hint && h("p", {}, hint),
    signed && h("div", { class: "chips" }, ...chips),
    h("div", { class: "numbers" }, hours.el, minutes.el),
  ].filter(Boolean), [
    ...(reset ? [{ label: reset.label, run: reset.run }] : []),
    CANCEL,
    {
      label: "Speichern",
      run: () => {
        if (minutes.number > 59) return "Minuten gehen von 0 bis 59.";
        const total = hours.number * 3600 + minutes.number * 60;
        if (total > max) return `Höchstens ${max / 3600} Stunden.`;
        onsave(negative ? -total : total);
      },
    },
  ]);
}

let toastTimer;

export function toast(text, action) {
  const el = document.getElementById("toast");
  clearTimeout(toastTimer);
  const hide = () => { el.hidden = true; };
  el.replaceChildren(h("span", {}, text));
  if (action) {
    el.append(h("button", { type: "button", onclick: () => { hide(); action.run(); } }, action.label));
  }
  el.hidden = false;
  toastTimer = setTimeout(hide, action ? 10000 : 4000);
}
