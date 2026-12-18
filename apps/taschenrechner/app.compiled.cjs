var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var app_exports = {};
__export(app_exports, {
  default: () => TaschenrechnerApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
function rechneSicher(roh) {
  const s = roh.replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!s) return 0;
  let pos = 0;
  const add = () => {
    let v = mul();
    while (pos < s.length && (s[pos] === "+" || s[pos] === "-")) {
      const op = s[pos++];
      v = op === "+" ? v + mul() : v - mul();
    }
    return v;
  };
  const mul = () => {
    let v = una();
    while (pos < s.length && (s[pos] === "*" || s[pos] === "/")) {
      const op = s[pos++];
      v = op === "*" ? v * una() : v / una();
    }
    return v;
  };
  const una = () => {
    if (s[pos] === "+") {
      pos++;
      return una();
    }
    if (s[pos] === "-") {
      pos++;
      return -una();
    }
    if (s[pos] === "(") {
      pos++;
      const v = add();
      if (s[pos] === ")") pos++;
      return v;
    }
    const st = pos;
    while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
    const n = Number(s.slice(st, pos));
    if (!Number.isFinite(n) || st === pos) throw new Error("Err");
    if (s[pos] === "%") {
      pos++;
      return n / 100;
    }
    return n;
  };
  const e = add();
  if (pos < s.length || !Number.isFinite(e)) throw new Error("Err");
  return Math.round(e * 1e10) / 1e10;
}
function TaschenrechnerApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [eingabe, setEingabe] = (0, import_react.useState)("0");
  const [bon, setBon] = (0, import_react.useState)(() => sdk.data.lade("rechenBon", []));
  const speichere = (neu) => {
    const k = neu.slice(0, 30);
    setBon(k);
    sdk.data.speichere("rechenBon", k);
  };
  const ausrechnen = () => {
    try {
      const w = String(rechneSicher(eingabe)).replace(".", ",");
      speichere([{ formel: eingabe, ergebnis: w }, ...bon]);
      setEingabe(w);
    } catch {
      setEingabe("Err");
      setTimeout(() => setEingabe("0"), 700);
    }
  };
  const faktor = (f, l) => {
    try {
      const w = String(Math.round(rechneSicher(eingabe) * f * 100) / 100).replace(".", ",");
      speichere([{ formel: `${eingabe} (${l})`, ergebnis: w }, ...bon]);
      setEingabe(w);
    } catch {
    }
  };
  const tasten = ["C", "(", ")", "\xF7", "7", "8", "9", "\xD7", "4", "5", "6", "-", "1", "2", "3", "+", "0", ",", "%", "="];
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full grid grid-cols-1 md:grid-cols-5 gap-3 p-3.5 select-none overflow-y-auto" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "md:col-span-3 flex flex-col gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3 flex flex-col items-end justify-between min-h-[72px]" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "w-full flex justify-between text-[10px] mx-ui-muted" }, /* @__PURE__ */ import_react.default.createElement("span", null, "\u{1F9EE} ", en ? "Calculator" : "Taschenrechner"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => navigator.clipboard?.writeText(eingabe), className: "text-[var(--lumina-accent-text)] font-bold cursor-pointer" }, "\u{1F4CB} ", en ? "Copy" : "Kopieren")), /* @__PURE__ */ import_react.default.createElement("input", { type: "text", value: eingabe, onChange: (e) => setEingabe(e.target.value), onKeyDown: (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      ausrechnen();
    }
  }, className: "w-full bg-transparent text-right text-2xl font-extrabold font-mono outline-none" })), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-3 gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => faktor(1.2, "+20%"), className: "mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer" }, "+20% MwSt"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => faktor(1 / 1.2, "Netto"), className: "mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer" }, "\xF71,2 Netto"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setEingabe((a) => a.length > 1 ? a.slice(0, -1) : "0"), className: "mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer" }, "\u232B")), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-4 gap-1.5 flex-1" }, tasten.map((t) => /* @__PURE__ */ import_react.default.createElement("button", { key: t, type: "button", onClick: () => {
    if (t === "C") setEingabe("0");
    else if (t === "=") ausrechnen();
    else setEingabe((a) => a === "0" && ![",", "+", "-", "\xD7", "\xF7"].includes(t) ? t : a + t);
  }, className: `${t === "=" ? "mx-ui-btn-primary" : t === "C" ? "mx-ui-chip" : "mx-ui-btn"} py-2.5 text-base font-extrabold cursor-pointer` }, t)))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card md:col-span-2 p-3 flex flex-col gap-2 max-h-72 md:max-h-full" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex justify-between pb-1.5 border-b border-[var(--mx-divider-color)]" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "text-[11px] font-extrabold uppercase" }, "\u{1F9FE} ", en ? "Tape" : "Rechenstreifen"), bon.length > 0 && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => speichere([]), className: "text-[10px] mx-ui-muted hover:underline cursor-pointer" }, en ? "Clear" : "Leeren")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex-1 overflow-y-auto space-y-1.5" }, bon.map((z, i) => /* @__PURE__ */ import_react.default.createElement("button", { key: i, type: "button", onClick: () => setEingabe(z.ergebnis), className: "mx-ui-subcard w-full text-right px-2.5 py-1.5 cursor-pointer block" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] mx-ui-muted font-mono truncate" }, z.formel, " ="), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-sm font-extrabold font-mono text-[var(--lumina-accent-text)]" }, z.ergebnis))))));
}
