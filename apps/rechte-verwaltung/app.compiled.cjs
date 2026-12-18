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
  default: () => RechteVerwaltungApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
function RechteVerwaltungApp({ sdk }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [sudoSt, setSudoSt] = (0, import_react.useState)({ istAdmin: false, rolle: "mitglied", entsperrt: false, restSekunden: 0 });
  const [benutzer, setBenutzer] = (0, import_react.useState)([]);
  const [aktivId, setAktivId] = (0, import_react.useState)("");
  const [meldung, setMeldung] = (0, import_react.useState)("");
  const [pinId, setPinId] = (0, import_react.useState)(null);
  const [pinText, setPinText] = (0, import_react.useState)("");
  const ladeAlles = (0, import_react.useCallback)(async () => {
    const [st, u] = await Promise.all([sdk.os.sudo.gibStatus(), sdk.os.ladeBenutzerUebersicht()]);
    setSudoSt(st);
    if (u?.benutzer) {
      setBenutzer(u.benutzer);
      setAktivId(u.aktiverBenutzerId || "");
    }
  }, [sdk.os]);
  (0, import_react.useEffect)(() => {
    void ladeAlles();
    const id = window.setInterval(() => void ladeAlles(), 4e3);
    return () => window.clearInterval(id);
  }, [ladeAlles]);
  const aendereRolle = async (u, neueRolle) => {
    const erg = await sdk.os.speichereBenutzerRechte({ id: u.id, name: u.name, emoji: u.emoji, rolle: neueRolle, standardRaum: u.standardRaum });
    setMeldung(erg.fehler || (en ? "\u2713 Role saved" : "\u2713 Rolle gespeichert"));
    await ladeAlles();
  };
  const speicherePin = async (u) => {
    const erg = await sdk.os.speichereBenutzerRechte({ id: u.id, name: u.name, emoji: u.emoji, rolle: u.rolle, standardRaum: u.standardRaum, neuePin: pinText.trim() || null });
    setMeldung(erg.fehler || (en ? "\u2713 PIN updated" : "\u2713 PIN aktualisiert"));
    setPinId(null);
    setPinText("");
    await ladeAlles();
  };
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3.5 flex flex-wrap items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-sm font-extrabold" }, "\u{1F510} ", en ? "Linux Root / Sudo Vault" : "Linux-Root & Sudo-Tresor"), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] mx-ui-muted" }, sudoSt.entsperrt ? en ? `Unlocked in RAM (${sudoSt.restSekunden}s left)` : `Im RAM freigegeben (noch ${sudoSt.restSekunden} Sek.)` : en ? "Locked \xB7 Password is never stored on disk" : "Verriegelt \xB7 Passwort ber\xFChrt niemals die Festplatte")), sudoSt.istAdmin ? sudoSt.entsperrt ? /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: async () => {
    await sdk.os.sudo.sperre();
    await ladeAlles();
  }, className: "mx-ui-btn px-3 py-1.5 font-extrabold cursor-pointer" }, "\u{1F512} ", en ? "Lock Now" : "Sofort verriegeln") : /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: async () => {
    await sdk.os.sudo.oeffnePasswortDialog(en ? "Unlock administrative Linux actions" : "Linux-Systemeingriffe freischalten");
    await ladeAlles();
  }, className: "mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer" }, "\u{1F511} ", en ? "Unlock Sudo\u2026" : "Sudo freigeben\u2026") : /* @__PURE__ */ import_react.default.createElement("span", { className: "mx-ui-chip px-2.5 py-1 font-bold" }, sudoSt.rolle)), meldung && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-chip px-3 py-2 font-bold" }, meldung), /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-ui-card p-3.5 space-y-2.5" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm" }, "\u{1F465} ", en ? "Household Users & Permissions" : "Haus-Benutzer & Rechte-Stufen"), benutzer.map((u) => /* @__PURE__ */ import_react.default.createElement("div", { key: u.id, className: "mx-ui-subcard p-2.5 space-y-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "text-lg" }, u.emoji), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("span", { className: "font-extrabold" }, u.name), u.id === aktivId && /* @__PURE__ */ import_react.default.createElement("span", { className: "mx-ui-chip ml-2 px-2 py-0.5 text-[10px] font-bold" }, en ? "Active" : "Aktiv"), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[10px] mx-ui-muted" }, "~/Matrixel-Heimat/users/", u.id, " (chmod 700) ", u.hatPin ? "\xB7 \u{1F522} PIN" : ""))), sudoSt.istAdmin ? /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-1.5" }, /* @__PURE__ */ import_react.default.createElement("select", { value: u.rolle, onChange: (e) => void aendereRolle(u, e.target.value), className: "mx-ui-input px-2 py-1 text-xs font-bold" }, /* @__PURE__ */ import_react.default.createElement("option", { value: "admin" }, "\u{1F451} Admin (Root/System)"), /* @__PURE__ */ import_react.default.createElement("option", { value: "mitglied" }, "\u{1F3E0} ", en ? "Member" : "Mitglied"), /* @__PURE__ */ import_react.default.createElement("option", { value: "kind" }, "\u{1F331} ", en ? "Child" : "Kind"), /* @__PURE__ */ import_react.default.createElement("option", { value: "gast" }, "\u{1F44B} ", en ? "Guest" : "Gast")), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => {
    setPinId(pinId === u.id ? null : u.id);
    setPinText("");
  }, className: "mx-ui-btn px-2.5 py-1 font-bold cursor-pointer" }, "\u{1F522} PIN")) : /* @__PURE__ */ import_react.default.createElement("span", { className: "mx-ui-chip px-2 py-0.5 font-bold" }, u.rolle)), pinId === u.id && /* @__PURE__ */ import_react.default.createElement("div", { className: "flex gap-1.5 pt-1" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "password", value: pinText, onChange: (e) => setPinText(e.target.value), placeholder: en ? "New PIN (empty = remove)" : "Neue PIN (leer = l\xF6schen)", className: "mx-ui-input flex-1 px-2.5 py-1" }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => void speicherePin(u), className: "mx-ui-btn-primary px-3 py-1 font-bold cursor-pointer" }, "OK"))))));
}
