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
  default: () => LaufwerkeUndTreiberApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
const formatGb = (b) => !b ? "0 GB" : b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`;
function LaufwerkeUndTreiberApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [tab, setTab] = (0, import_react.useState)("disks");
  const [daten, setDaten] = (0, import_react.useState)(null);
  const [ziel, setZiel] = (0, import_react.useState)(null);
  const [fsTyp, setFsTyp] = (0, import_react.useState)("exfat");
  const [label, setLabel] = (0, import_react.useState)("MATRIXEL");
  const [meldung, setMeldung] = (0, import_react.useState)("");
  const [laeuft, setLaeuft] = (0, import_react.useState)(false);
  const lade = (0, import_react.useCallback)(async () => {
    const r = await sdk.os.leseLaufwerkeUndTreiber();
    if (r) setDaten(r);
  }, [sdk.os]);
  (0, import_react.useEffect)(() => {
    void lade();
  }, [lade]);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)]" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-sm font-extrabold" }, "\u{1F4BD} ", en ? "Disks, Partitions & Drivers" : "Laufwerke, Partitionen & Treiber"), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] mx-ui-muted" }, daten?.kernelVersion || "Linux")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setTab("disks"), className: `${tab === "disks" ? "mx-ui-btn-primary" : "mx-ui-btn"} px-3 py-1.5 font-extrabold cursor-pointer` }, "\u{1F4BD} ", en ? "Partitions" : "Partitionen"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setTab("drivers"), className: `${tab === "drivers" ? "mx-ui-btn-primary" : "mx-ui-btn"} px-3 py-1.5 font-extrabold cursor-pointer` }, "\u{1F9E9} ", en ? "Drivers" : "Treiber"))), meldung && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-chip px-3 py-2 font-bold" }, meldung), !daten ? /* @__PURE__ */ import_react.default.createElement("div", { className: "py-8 text-center mx-ui-muted" }, en ? "Reading hardware\u2026" : "Lese Linux-Hardware\u2026") : tab === "disks" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "space-y-3" }, (daten.laufwerke || []).map((disk) => /* @__PURE__ */ import_react.default.createElement("div", { key: disk.pfad, className: "mx-ui-card p-3.5 space-y-2.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-extrabold text-sm" }, disk.wechselmedium ? "\u{1F50C} " : "\u{1F4BD} ", disk.modell), /* @__PURE__ */ import_react.default.createElement("span", { className: "ml-2 text-[11px] font-mono mx-ui-muted" }, disk.pfad, " \xB7 ", disk.bus)), /* @__PURE__ */ import_react.default.createElement("span", { className: "mx-ui-chip px-2 py-0.5 font-extrabold" }, formatGb(disk.groesseBytes))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-subcard h-7 w-full overflow-hidden flex p-0.5 gap-0.5" }, (disk.partitionen || []).map((p) => /* @__PURE__ */ import_react.default.createElement("div", { key: p.pfad, style: { width: `${Math.max(14, Math.round(p.groesseBytes / Math.max(1, disk.groesseBytes) * 100))}%` }, className: "mx-ui-chip h-full flex items-center justify-center px-1.5 text-[10px] font-extrabold truncate" }, p.name, " \xB7 ", p.dateisystem || "raw"))), /* @__PURE__ */ import_react.default.createElement("div", { className: "space-y-1.5" }, (disk.partitionen || []).map((p) => /* @__PURE__ */ import_react.default.createElement("div", { key: p.pfad, className: "mx-ui-subcard flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "space-x-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-mono font-bold" }, p.pfad), /* @__PURE__ */ import_react.default.createElement("span", { className: "font-bold text-[var(--lumina-accent-text)]" }, p.dateisystem.toUpperCase()), /* @__PURE__ */ import_react.default.createElement("span", { className: "mx-ui-muted" }, formatGb(p.groesseBytes)), p.mountpunkt && /* @__PURE__ */ import_react.default.createElement("span", { className: "font-mono mx-ui-muted" }, "\u2192 ", p.mountpunkt)), disk.systemPlatte ? /* @__PURE__ */ import_react.default.createElement("span", { className: "text-[10px] mx-ui-muted" }, "\u{1F6E1}\uFE0F ", en ? "Protected" : "System gesch\xFCtzt") : /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setZiel(p.pfad), className: "mx-ui-btn px-2.5 py-1 text-[10px] font-extrabold cursor-pointer" }, "\u{1F9F9} ", en ? "Format\u2026" : "Formatieren\u2026")))))), ziel && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-danger-box p-3.5 space-y-2.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u26A0\uFE0F ", en ? `Format ${ziel} (sudo)?` : `Wechselmedium ${ziel} formatieren (sudo)?`), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-2" }, /* @__PURE__ */ import_react.default.createElement("select", { value: fsTyp, onChange: (e) => setFsTyp(e.target.value), className: "mx-ui-input px-2.5 py-1.5 font-bold" }, /* @__PURE__ */ import_react.default.createElement("option", { value: "exfat" }, "exFAT"), /* @__PURE__ */ import_react.default.createElement("option", { value: "vfat" }, "FAT32"), /* @__PURE__ */ import_react.default.createElement("option", { value: "ext4" }, "ext4")), /* @__PURE__ */ import_react.default.createElement("input", { type: "text", value: label, onChange: (e) => setLabel(e.target.value), className: "mx-ui-input px-2.5 py-1.5 font-bold w-32" }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", disabled: laeuft, onClick: async () => {
    setLaeuft(true);
    const e = await sdk.os.formatiereWechselmedium(ziel, fsTyp, label);
    setMeldung(e.nachricht);
    setZiel(null);
    setLaeuft(false);
    await lade();
  }, className: "mx-ui-btn-primary px-3 py-1.5 font-extrabold cursor-pointer" }, laeuft ? "\u2026" : en ? "Format Now" : "Jetzt formatieren"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setZiel(null), className: "mx-ui-btn px-3 py-1.5 font-bold cursor-pointer" }, en ? "Cancel" : "Abbrechen")))) : /* @__PURE__ */ import_react.default.createElement("div", { className: "space-y-2" }, (daten.treiber || []).map((t) => /* @__PURE__ */ import_react.default.createElement("div", { key: t.slot, className: "mx-ui-card p-3 flex flex-wrap items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] uppercase tracking-wider font-bold text-[var(--lumina-accent-text)]" }, t.kategorie, " \xB7 PCI ", t.slot), /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold truncate" }, t.geraet), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] mx-ui-muted" }, "Module: ", t.kernelModule)), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-chip px-2.5 py-1 font-mono text-[11px] font-extrabold shrink-0" }, "\u2713 ", t.kernelTreiber)))));
}
