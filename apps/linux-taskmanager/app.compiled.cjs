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
  default: () => LinuxTaskmanagerApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
function LinuxTaskmanagerApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [daten, setDaten] = (0, import_react.useState)(null);
  const [filter, setFilter] = (0, import_react.useState)("");
  const [meldung, setMeldung] = (0, import_react.useState)("");
  const [pausiert, setPausiert] = (0, import_react.useState)(false);
  const lade = (0, import_react.useCallback)(async () => {
    const s = await sdk.os.leseTasks();
    if (s) setDaten(s);
  }, [sdk.os]);
  (0, import_react.useEffect)(() => {
    void lade();
    if (pausiert) return;
    const id = window.setInterval(() => void lade(), 2500);
    return () => window.clearInterval(id);
  }, [lade, pausiert]);
  if (!daten) return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full p-5 flex items-center justify-center" }, en ? "Loading telemetry\u2026" : "Lade Systemtelemetrie\u2026");
  const gefiltert = (daten.prozesse || []).filter((p) => !filter.trim() || p.name.toLowerCase().includes(filter.toLowerCase()) || String(p.pid).includes(filter));
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)]" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-sm font-extrabold" }, "\u{1F4CA} ", en ? "Linux Task Manager" : "Linux-Taskmanager", " \xB7 ", daten.hostname), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] mx-ui-muted" }, daten.cpuModell, " (", daten.cpuKerne, " Threads)")), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setPausiert((p) => !p), className: `${pausiert ? "mx-ui-btn-primary" : "mx-ui-btn"} px-3 py-1.5 font-extrabold cursor-pointer` }, pausiert ? en ? "\u25B6\uFE0F Resume" : "\u25B6\uFE0F Fortsetzen" : "\u23F8\uFE0F Live (2,5s)")), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-3 gap-2.5" }, [
    { titel: "\u26A1 CPU", wert: `${daten.cpuProzent}%${daten.cpuTempGrad ? ` \xB7 ${daten.cpuTempGrad}\xB0C` : ""}`, pct: daten.cpuProzent, sub: `Load: ${daten.cpuLoad1m}` },
    { titel: "\u{1F9E0} RAM", wert: `${daten.ramProzent}%`, pct: daten.ramProzent, sub: `${(daten.ramBelegtMb / 1024).toFixed(1)} / ${(daten.ramGesamtMb / 1024).toFixed(1)} GB` },
    { titel: "\u{1F3AE} GPU / VRAM", wert: daten.gpu?.erkannt ? `${daten.gpu.auslastungProzent}%` : "\u2014", pct: daten.gpu?.vramGesamtMb ? Math.round(daten.gpu.vramBelegtMb / daten.gpu.vramGesamtMb * 100) : 0, sub: daten.gpu?.erkannt ? `VRAM: ${(daten.gpu.vramBelegtMb / 1024).toFixed(1)} / ${(daten.gpu.vramGesamtMb / 1024).toFixed(1)} GB` : daten.gpu?.modell }
  ].map((k) => /* @__PURE__ */ import_react.default.createElement("div", { key: k.titel, className: "mx-ui-card p-3 space-y-1.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex justify-between font-bold" }, /* @__PURE__ */ import_react.default.createElement("span", null, k.titel), /* @__PURE__ */ import_react.default.createElement("span", { className: "tabular-nums" }, k.wert)), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-subcard h-2.5 overflow-hidden p-0" }, /* @__PURE__ */ import_react.default.createElement("div", { style: { width: `${Math.min(100, k.pct)}%`, background: "var(--lumina-accent)" }, className: "h-full" })), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] mx-ui-muted truncate" }, k.sub)))), meldung && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-chip px-3 py-2 font-bold" }, meldung), /* @__PURE__ */ import_react.default.createElement("input", { type: "text", value: filter, onChange: (e) => setFilter(e.target.value), placeholder: en ? "\u{1F50D} Filter process or PID\u2026" : "\u{1F50D} Prozess oder PID filtern\u2026", className: "mx-ui-input w-full px-3 py-2 text-xs" }), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card flex-1 overflow-y-auto p-1" }, /* @__PURE__ */ import_react.default.createElement("table", { className: "w-full text-left border-collapse" }, /* @__PURE__ */ import_react.default.createElement("thead", { className: "text-[10px] uppercase mx-ui-muted border-b border-[var(--mx-divider-color)]" }, /* @__PURE__ */ import_react.default.createElement("tr", null, /* @__PURE__ */ import_react.default.createElement("th", { className: "py-2 px-2" }, "PID"), /* @__PURE__ */ import_react.default.createElement("th", { className: "py-2 px-2" }, en ? "Process" : "Prozess"), /* @__PURE__ */ import_react.default.createElement("th", { className: "py-2 px-2 text-right" }, "CPU"), /* @__PURE__ */ import_react.default.createElement("th", { className: "py-2 px-2 text-right" }, "RAM"), /* @__PURE__ */ import_react.default.createElement("th", { className: "py-2 px-2 text-right" }, en ? "Action" : "Aktion"))), /* @__PURE__ */ import_react.default.createElement("tbody", null, gefiltert.map((p) => /* @__PURE__ */ import_react.default.createElement("tr", { key: p.pid, className: "border-t border-[var(--mx-divider-color)]" }, /* @__PURE__ */ import_react.default.createElement("td", { className: "py-1.5 px-2 font-mono mx-ui-muted" }, p.pid), /* @__PURE__ */ import_react.default.createElement("td", { className: "py-1.5 px-2 font-bold" }, p.name), /* @__PURE__ */ import_react.default.createElement("td", { className: "py-1.5 px-2 text-right font-mono" }, p.cpuProzent, "%"), /* @__PURE__ */ import_react.default.createElement("td", { className: "py-1.5 px-2 text-right font-mono" }, p.ramMb, " MB"), /* @__PURE__ */ import_react.default.createElement("td", { className: "py-1.5 px-2 text-right" }, p.schuetzenwert ? /* @__PURE__ */ import_react.default.createElement("span", { className: "text-[10px] mx-ui-muted" }, "\u{1F6E1}\uFE0F") : /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: async () => {
    const e = await sdk.os.beendeProzess(p.pid);
    setMeldung(e.nachricht);
    void lade();
  }, className: "mx-ui-btn px-2 py-0.5 text-[10px] font-extrabold cursor-pointer" }, en ? "End" : "Beenden"))))))));
}
