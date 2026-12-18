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
  default: () => WeckerUndKlangApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
const KLAENGE = [
  { id: "harfe", de: "\u{1F3D4}\uFE0F Tiroler Harfe", en: "\u{1F3D4}\uFE0F Alpine Harp" },
  { id: "klangschale", de: "\u{1F963} Klangschale", en: "\u{1F963} Singing Bowl" },
  { id: "klassisch", de: "\u{1F514} Klassisch", en: "\u{1F514} Classic Bell" },
  { id: "natur", de: "\u{1F426} Vogelruf", en: "\u{1F426} Morning Birds" },
  { id: "piepser", de: "\u{1F6A8} K\xFCchen-Piepser", en: "\u{1F6A8} Kitchen Beep" }
];
function WeckerUndKlangApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const wEngine = sdk.os.wecker;
  const [st, setSt] = (0, import_react.useState)(() => wEngine.gibZustand());
  const [zeit, setZeit] = (0, import_react.useState)("07:00");
  const [titel, setTitel] = (0, import_react.useState)("");
  const [klang, setKlang] = (0, import_react.useState)("harfe");
  const [eigeneMin, setEigeneMin] = (0, import_react.useState)("10");
  const [stoppLaeuft, setStoppLaeuft] = (0, import_react.useState)(false);
  const [stoppMs, setStoppMs] = (0, import_react.useState)(0);
  (0, import_react.useEffect)(() => wEngine.subscribe(() => setSt({ ...wEngine.gibZustand() })), [wEngine]);
  (0, import_react.useEffect)(() => {
    if (!stoppLaeuft) return;
    const id = window.setInterval(() => setStoppMs((m) => m + 100), 100);
    return () => window.clearInterval(id);
  }, [stoppLaeuft]);
  const formatRest = (zielMs) => {
    const rest = Math.max(0, Math.ceil((zielMs - Date.now()) / 1e3));
    return `${String(Math.floor(rest / 60)).padStart(2, "0")}:${String(rest % 60).padStart(2, "0")}`;
  };
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3 space-y-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u{1F514} ", en ? "Soundscapes (Click to test)" : "Matrixel-Klangwelten (Anklicken zum Probeh\xF6ren)"), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-1.5" }, KLAENGE.map((k) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: k.id,
      type: "button",
      onClick: () => {
        setKlang(k.id);
        wEngine.spieleKlangProbe(k.id);
      },
      className: `${klang === k.id ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2.5 py-1.5 font-bold cursor-pointer`
    },
    en ? k.en : k.de
  )))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3 space-y-2.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u23F3 ", en ? "Quick Timers (Background)" : "Schnell-Timer (laufen im Hintergrund weiter!)"), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-2 sm:grid-cols-4 gap-1.5" }, [
    { sek: 180, l: en ? "\u{1F375} 3m Tea" : "\u{1F375} 3 Min. Tee" },
    { sek: 480, l: en ? "\u{1F35D} 8m Pasta" : "\u{1F35D} 8 Min. Pasta" },
    { sek: 900, l: en ? "\u{1F355} 15m Oven" : "\u{1F355} 15 Min. Ofen" },
    { sek: 1500, l: en ? "\u{1F3AF} 25m Focus" : "\u{1F3AF} 25 Min. Fokus" }
  ].map((p) => /* @__PURE__ */ import_react.default.createElement("button", { key: p.sek, type: "button", onClick: () => wEngine.starteTimer(p.l, p.sek, klang), className: "mx-ui-btn py-2 font-extrabold cursor-pointer" }, p.l))), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "number", min: 1, max: 480, value: eigeneMin, onChange: (e) => setEigeneMin(e.target.value), className: "mx-ui-input w-20 px-2.5 py-1.5 font-mono font-bold" }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => wEngine.starteTimer(`${eigeneMin} Min.`, (Number(eigeneMin) || 5) * 60, klang), className: "mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer" }, "+ ", en ? "Start Min. Timer" : "Minuten-Timer starten")), (st.timer || []).map((tm) => /* @__PURE__ */ import_react.default.createElement("div", { key: tm.id, className: "mx-ui-subcard flex items-center justify-between px-3 py-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-bold" }, tm.titel), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-mono text-base font-extrabold text-[var(--lumina-accent-text)]" }, formatRest(tm.zielMs)), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => wEngine.loescheTimer(tm.id), className: "mx-ui-btn px-2 py-0.5 text-[10px] font-bold cursor-pointer" }, "\u2715"))))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3 space-y-2.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u23F0 ", en ? "Alarm Clocks" : "Wecker"), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "time", value: zeit, onChange: (e) => setZeit(e.target.value), className: "mx-ui-input px-2.5 py-1.5 font-mono font-extrabold text-sm" }), /* @__PURE__ */ import_react.default.createElement("input", { type: "text", value: titel, onChange: (e) => setTitel(e.target.value), placeholder: en ? "Label (e.g. Wake up, Medicine)\u2026" : "Name (z. B. Aufstehen, Aro Gassi)\u2026", className: "mx-ui-input flex-1 min-w-[140px] px-2.5 py-1.5" }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => {
    wEngine.fuegeWeckerHinzu(zeit, titel, klang);
    setTitel("");
  }, className: "mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer" }, "+ ", en ? "Add Alarm" : "Wecker stellen")), (st.wecker || []).map((w) => /* @__PURE__ */ import_react.default.createElement("div", { key: w.id, className: "mx-ui-subcard flex items-center justify-between px-3 py-2" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-mono text-base font-extrabold mr-2" }, w.zeit), /* @__PURE__ */ import_react.default.createElement("span", { className: "font-bold" }, w.titel), /* @__PURE__ */ import_react.default.createElement("span", { className: "ml-2 text-[10px] mx-ui-muted" }, "(", w.klang, ")")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => wEngine.schalteWecker(w.id), className: `${w.aktiv ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2.5 py-1 font-extrabold cursor-pointer` }, w.aktiv ? "EIN" : "AUS"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => wEngine.loescheWecker(w.id), className: "mx-ui-btn px-2 py-1 font-bold cursor-pointer" }, "\u{1F5D1}\uFE0F"))))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3 flex items-center justify-between" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] uppercase font-bold mx-ui-muted" }, "\u23F1\uFE0F ", en ? "Stopwatch" : "Stoppuhr"), /* @__PURE__ */ import_react.default.createElement("div", { className: "font-mono text-xl font-extrabold" }, (stoppMs / 1e3).toFixed(1), " s")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setStoppLaeuft((s) => !s), className: "mx-ui-btn-primary px-3 py-1.5 font-extrabold cursor-pointer" }, stoppLaeuft ? "\u23F8\uFE0F Stop" : "\u25B6\uFE0F Start"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => {
    setStoppLaeuft(false);
    setStoppMs(0);
  }, className: "mx-ui-btn px-3 py-1.5 font-bold cursor-pointer" }, "\u21BA 0,0"))));
}
