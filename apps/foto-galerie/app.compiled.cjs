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
  default: () => FotoGalerieDeluxeApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
const FILTER = [
  { id: "normal", label: "\u2728 Original", css: "none" },
  { id: "gold", label: "\u{1F305} Gold", css: "sepia(0.28) saturate(1.45) contrast(1.08)" },
  { id: "polaroid", label: "\u{1F39E}\uFE0F 1984", css: "contrast(1.15) brightness(1.06) sepia(0.22) saturate(0.88)" },
  { id: "noir", label: "\u{1F3A9} Noir", css: "grayscale(1) contrast(1.35)" },
  { id: "cyber", label: "\u{1F52E} Cyber", css: "hue-rotate(28deg) saturate(1.85) contrast(1.18)" }
];
function FotoGalerieDeluxeApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [bilder, setBilder] = (0, import_react.useState)([]);
  const [ansicht, setAnsicht] = (0, import_react.useState)("polaroid");
  const [ordner, setOrdner] = (0, import_react.useState)("ALLE");
  const [aktivIdx, setAktivIdx] = (0, import_react.useState)(0);
  const [filterId, setFilterId] = (0, import_react.useState)("normal");
  const [zoom, setZoom] = (0, import_react.useState)(1);
  const [rot, setRot] = (0, import_react.useState)(0);
  const [flip, setFlip] = (0, import_react.useState)(false);
  const [kino, setKino] = (0, import_react.useState)(false);
  const [klang, setKlang] = (0, import_react.useState)(false);
  const [seed, setSeed] = (0, import_react.useState)(1);
  const audioRef = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    void sdk.os.listeGalerieBilder().then((b) => setBilder(b));
    return () => {
      if (audioRef.current) void audioRef.current.close().catch(() => {
      });
    };
  }, [sdk.os]);
  const ordnerListe = (0, import_react.useMemo)(() => ["ALLE", ...Array.from(new Set(bilder.map((b) => b.ordner)))], [bilder]);
  const sichtbar = (0, import_react.useMemo)(() => ordner === "ALLE" ? bilder : bilder.filter((b) => b.ordner === ordner), [bilder, ordner]);
  const aktBild = sichtbar[aktivIdx] || sichtbar[0] || null;
  const aktFilter = FILTER.find((f) => f.id === filterId) || FILTER[0];
  const spieleAkkord = (0, import_react.useCallback)(() => {
    if (!klang) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!audioRef.current) audioRef.current = new Ctx();
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.setValueAtTime([261.63, 329.63, 392, 493.88][Math.floor(Math.random() * 4)], ctx.currentTime);
      g.gain.setValueAtTime(1e-3, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.35);
      g.gain.exponentialRampToValueAtTime(1e-4, ctx.currentTime + 2.8);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 2.9);
    } catch {
    }
  }, [klang]);
  (0, import_react.useEffect)(() => {
    if (!kino || sichtbar.length < 2) return;
    spieleAkkord();
    const id = window.setInterval(() => {
      setAktivIdx((i) => (i + 1) % sichtbar.length);
      spieleAkkord();
    }, 4200);
    return () => window.clearInterval(id);
  }, [kino, sichtbar.length, spieleAkkord]);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full flex flex-col gap-2.5 p-4 select-none overflow-hidden text-xs" }, /* @__PURE__ */ import_react.default.createElement("style", null, `@keyframes mxKenBurns { 0%{transform:scale(1) translate(0,0)} 50%{transform:scale(1.14) translate(-10px,-7px)} 100%{transform:scale(1.04) translate(8px,5px)} }`), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)] shrink-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u{1F4F8}\u2728 ", en ? "Photo Salon Deluxe" : "Foto-Salon Deluxe", " (", sichtbar.length, ")"), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-1.5" }, [
    { id: "polaroid", l: en ? "\u{1F0CF} Polaroids" : "\u{1F0CF} Polaroid-Tisch" },
    { id: "raster", l: en ? "\u229E Grid" : "\u229E Leuchttisch" },
    { id: "buehne", l: en ? "\u{1F3AC} Cinema" : "\u{1F3AC} Dunkelkammer" }
  ].map((m) => /* @__PURE__ */ import_react.default.createElement("button", { key: m.id, type: "button", onClick: () => setAnsicht(m.id), className: `${ansicht === m.id ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2.5 py-1.5 font-extrabold cursor-pointer` }, m.l)), /* @__PURE__ */ import_react.default.createElement("select", { value: ordner, onChange: (e) => {
    setOrdner(e.target.value);
    setAktivIdx(0);
  }, className: "mx-ui-input px-2 py-1 font-bold" }, ordnerListe.map((o) => /* @__PURE__ */ import_react.default.createElement("option", { key: o, value: o }, "\u{1F4C2} ", o))))), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-1.5 shrink-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-1" }, FILTER.map((f) => /* @__PURE__ */ import_react.default.createElement("button", { key: f.id, type: "button", onClick: () => setFilterId(f.id), className: `${filterId === f.id ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2 py-1 text-[11px] font-bold cursor-pointer` }, f.label))), ansicht === "polaroid" && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setSeed((s) => s + 1), className: "mx-ui-btn px-2.5 py-1 font-extrabold cursor-pointer" }, "\u{1F3B2} ", en ? "Shuffle" : "Neu mischen")), sichtbar.length === 0 ? /* @__PURE__ */ import_react.default.createElement("div", { className: "flex-1 flex items-center justify-center mx-ui-muted" }, en ? "No images found yet." : "Noch keine Bilder im Heimatordner gefunden.") : ansicht === "polaroid" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-subcard flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5 items-start" }, sichtbar.map((b, idx) => /* @__PURE__ */ import_react.default.createElement("button", { key: b.relPath, type: "button", onClick: () => {
    setAktivIdx(idx);
    setAnsicht("buehne");
  }, style: { transform: `rotate(${(idx * 37 + seed * 19) % 15 - 7}deg)` }, className: "mx-ui-card p-2 pb-3.5 shadow-lg hover:scale-105 hover:z-10 transition cursor-pointer text-left" }, /* @__PURE__ */ import_react.default.createElement("img", { src: sdk.os.baueDateiStreamUrl(b.relPath), alt: b.name, loading: "lazy", style: { filter: aktFilter.css }, className: "w-full h-28 object-cover rounded" }), /* @__PURE__ */ import_react.default.createElement("div", { className: "mt-1.5 font-serif italic text-xs font-bold truncate" }, b.name)))) : ansicht === "raster" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-2.5" }, sichtbar.map((b, idx) => /* @__PURE__ */ import_react.default.createElement("button", { key: b.relPath, type: "button", onClick: () => {
    setAktivIdx(idx);
    setAnsicht("buehne");
  }, className: "mx-ui-card overflow-hidden h-32 cursor-pointer p-1" }, /* @__PURE__ */ import_react.default.createElement("img", { src: sdk.os.baueDateiStreamUrl(b.relPath), alt: b.name, loading: "lazy", style: { filter: aktFilter.css }, className: "w-full h-full object-cover rounded" })))) : /* @__PURE__ */ import_react.default.createElement("div", { className: "flex-1 flex flex-col gap-2 min-h-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-subcard flex-1 relative overflow-hidden flex items-center justify-center min-h-[200px]" }, aktBild && /* @__PURE__ */ import_react.default.createElement("img", { key: `${aktBild.relPath}-${kino}`, src: sdk.os.baueDateiStreamUrl(aktBild.relPath), alt: aktBild.name, style: { filter: aktFilter.css, transform: kino ? void 0 : `scale(${zoom}) rotate(${rot}deg) scaleX(${flip ? -1 : 1})`, animation: kino ? "mxKenBurns 4.4s ease-in-out infinite alternate" : void 0 }, className: "max-h-full max-w-full object-contain transition-transform" }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setAktivIdx((i) => (i - 1 + sichtbar.length) % sichtbar.length), className: "mx-ui-btn absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 font-extrabold cursor-pointer" }, "\u25C0"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setAktivIdx((i) => (i + 1) % sichtbar.length), className: "mx-ui-btn absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 font-extrabold cursor-pointer" }, "\u25B6")), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card flex flex-wrap items-center justify-between gap-1.5 p-2 shrink-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setKino((k) => !k), className: `${kino ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2.5 py-1 font-extrabold cursor-pointer` }, kino ? "\u23F9\uFE0F Stop" : "\u{1F3AC} Ken-Burns"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setKlang((k) => !k), className: `${klang ? "mx-ui-btn-primary" : "mx-ui-btn"} px-2.5 py-1 font-bold cursor-pointer` }, "\u{1F3B6} ", klang ? "ON" : "OFF")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setZoom((z) => Math.min(4, +(z + 0.35).toFixed(2))), className: "mx-ui-btn px-2 py-1 font-bold cursor-pointer" }, "\u{1F50D}+"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => {
    setZoom(1);
    setRot(0);
    setFlip(false);
  }, className: "mx-ui-btn px-2 py-1 font-bold cursor-pointer" }, "100%"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setRot((r) => (r + 90) % 360), className: "mx-ui-btn px-2 py-1 font-bold cursor-pointer" }, "\u21BB"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setFlip((f) => !f), className: "mx-ui-btn px-2 py-1 font-bold cursor-pointer" }, "\u21C6")))));
}
