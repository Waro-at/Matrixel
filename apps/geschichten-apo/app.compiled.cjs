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
  default: () => GeschichtenApoApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
const START_SCHATZTRUHE = [
  {
    id: "aro-leuchtgeschirr",
    titel: "Aro und das goldene Leuchtgeschirr",
    emoji: "\u{1F415}\u2728",
    spender: "Gespendet von Romana & Walter aus Tirol",
    sprache: "Deutsch",
    eingebaut: true,
    inhalt: "Als es \xFCber den Tiroler Bergen dunkel wurde, bekam der treue Hund Aro ein wunderbares Leuchtgeschirr. Jeden Abend lief Aro zu den Kindern, denen das Gehen schwerfiel, stupste sanft ihre Hand an und leuchtete ihnen wie ein kleiner warmer Stern den Weg. Und immer wenn ein Kind l\xE4chelte, funkelte Aros Geschirr noch doppelt so hell!"
  },
  {
    id: "tigerente-turbo-rollen",
    titel: "Die kleine Tigerente mit den Sonnen-Rollen",
    emoji: "\u{1F42F}\u{1F986}",
    spender: "Lebenshilfe-Edition \xB7 Frei f\xFCr alle Kinder",
    sprache: "Deutsch",
    eingebaut: true,
    inhalt: "Die kleine gelb-schwarze Tigerente konnte nicht so schnell flattern wie die Wildg\xE4nse. Aber sie hatte vier goldene R\xE4der, die im Sonnenschein glitzerten! Als ein kleiner Igel m\xFCde am Wegesrand sa\xDF, nahm die Tigerente ihn huckepack mit. Da merkten alle Tiere im Wald: Wer Rollen hat, kann sogar Freunde tragen!"
  },
  {
    id: "stern-eigenes-tempo",
    titel: "Der kleine Stern, der im eigenen Takt funkelte",
    emoji: "\u{1F31F}\u{1F49B}",
    spender: "KI-Benefiz Schatztruhe",
    sprache: "Deutsch",
    eingebaut: true,
    inhalt: "Hoch am Nachthimmel gab es einen kleinen Stern, der viel langsamer blinkte als alle anderen. Erst war er traurig. Doch unten am Fenster sa\xDF ein Kind, das den schnellen Sternen gar nicht folgen konnte \u2013 aber unseren ruhigen kleinen Stern sah es ganz genau und schlief gl\xFCcklich unter seinem warmen Licht ein."
  }
];
const WUNSCH_SPRACHEN = [
  "Deutsch",
  "Tiroler Mundart",
  "T\xFCrkisch (T\xFCrk\xE7e)",
  "Ukrainisch (\u0423\u043A\u0440\u0430\u0457\u043D\u0441\u044C\u043A\u0430)",
  "Kroatisch / Bosnisch / Serbisch",
  "Arabisch (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
  "Polnisch (Polski)",
  "Englisch (English)"
];
function GeschichtenApoApp({ sdk }) {
  const [tab, setTab] = (0, import_react.useState)("lesen");
  const [gespendete, setGespendete] = (0, import_react.useState)([]);
  const [aktiv, setAktiv] = (0, import_react.useState)(START_SCHATZTRUHE[0]);
  const [kindName, setKindName] = (0, import_react.useState)("");
  const [lieblingsTier, setLieblingsTier] = (0, import_react.useState)("kleiner Drache");
  const [wunschSprache, setWunschSprache] = (0, import_react.useState)("Deutsch");
  const [spendeTitel, setSpendeTitel] = (0, import_react.useState)("");
  const [spendeVon, setSpendeVon] = (0, import_react.useState)("");
  const [spendeText, setSpendeText] = (0, import_react.useState)("");
  (0, import_react.useEffect)(() => {
    const lade = () => {
      const list = sdk.data.ladeGemeinsam("gespendeteGeschichten", []);
      if (Array.isArray(list)) setGespendete(list);
    };
    lade();
    return sdk.data.abonniere("gespendeteGeschichten", lade, true);
  }, [sdk]);
  const alleGeschichten = [...START_SCHATZTRUHE, ...gespendete];
  const liesVor = (g) => {
    setAktiv(g);
    sdk.ai.liesVor(`${g.titel}. ${g.inhalt}`);
  };
  const stoppeVorlesen = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };
  const zaubereWunschMaerchen = () => {
    const nameTeil = kindName.trim() ? `f\xFCr das Kind \u201E${kindName.trim()}\u201C` : "f\xFCr ein wunderbares Kind";
    const prompt = [
      `\u{1F9DA}\u{1F42F} GESCHICHTEN-APO (Mutmach-M\xE4rchen in Muttersprache: ${wunschSprache}):`,
      `Bitte erz\xE4hle eine herzerw\xE4rmende, tr\xF6stliche und mutmachende Vorlese-Geschichte (ca. 150\u2013220 W\xF6rter) ${nameTeil}.`,
      `Hauptfigur / Lieblingstier: ${lieblingsTier || "Tigerente"}.`,
      `Sprache: Bitte komplett und nat\xFCrlich in **${wunschSprache}** schreiben (zum direkten lauten Vorlesen!).`,
      `Tonfall: Liebevoll, geborgen, st\xE4rkend, ohne Belehrung \u2013 so warm wie eine Umarmung vor dem Einschlafen.`
    ].join("\n");
    sdk.ai.sendeAnChat(prompt);
    sdk.ui.benachrichtige("\u2728 Wunsch-M\xE4rchen wurde an die Vorlese-Fee im Chat \xFCbergeben!", "erfolg");
  };
  const spendeEigeneGeschichte = async () => {
    if (!spendeTitel.trim() || !spendeText.trim()) return;
    const neu = {
      id: `spende-${Date.now()}`,
      titel: spendeTitel.trim(),
      emoji: "\u{1F49B}\u{1F4D6}",
      spender: spendeVon.trim() ? `Gespendet von ${spendeVon.trim()}` : "Anonyme Herzens-Spende",
      sprache: "Schatztruhe",
      inhalt: spendeText.trim()
    };
    const liste = [neu, ...gespendete];
    setGespendete(liste);
    setAktiv(neu);
    setSpendeTitel("");
    setSpendeText("");
    setTab("lesen");
    sdk.data.speichereGemeinsam("gespendeteGeschichten", liste);
    sdk.ui.benachrichtige("\u{1F49B} Danke! Deine Geschichte liegt jetzt in der gemeinsamen Schatztruhe!", "erfolg");
  };
  const loescheSpende = async (g) => {
    await sdk.trash.legeInPapierkorb(g.id, g.titel, g);
    const rest = gespendete.filter((x) => x.id !== g.id);
    setGespendete(rest);
    if (aktiv.id === g.id) setAktiv(START_SCHATZTRUHE[0]);
    sdk.data.speichereGemeinsam("gespendeteGeschichten", rest);
  };
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "h-full flex flex-col gap-3 p-4 overflow-y-auto" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-extrabold text-sm sm:text-base flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement("span", null, "\u{1F9DA}\u{1F4D6}"), /* @__PURE__ */ import_react.default.createElement("span", null, "Geschichten-Apo \xB7 Spende eine Geschichte!")), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] opacity-75" }, "0 \u20AC Offline-Schatztruhe + Paten-Prinzip: Mit 1 \u20AC KI-Guthaben entstehen 50 pers\xF6nliche M\xE4rchen in jeder Muttersprache!")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-1.5" }, [
    { id: "lesen", label: "\u{1F4D6} Schatztruhe" },
    { id: "wuenschen", label: "\u2728 Wunsch-M\xE4rchen" },
    { id: "spenden", label: "\u{1F49B} Geschichte spenden" }
  ].map((t) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: t.id,
      type: "button",
      onClick: () => setTab(t.id),
      className: `rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${tab === t.id ? "bg-amber-400 text-zinc-950 shadow" : "mx-btn"}`
    },
    t.label
  )))), tab === "lesen" && /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "md:col-span-5 flex flex-col gap-2" }, alleGeschichten.map((g) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: g.id,
      type: "button",
      "data-mx-kachel": "true",
      onClick: () => setAktiv(g),
      className: `rounded-2xl border p-3 text-left cursor-pointer transition flex items-center gap-3 ${aktiv.id === g.id ? "border-amber-400 bg-amber-400/15 shadow" : "mx-card opacity-85 hover:opacity-100"}`
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "text-3xl shrink-0" }, g.emoji),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold text-xs sm:text-sm truncate" }, g.titel), /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] opacity-70 truncate" }, g.spender))
  ))), /* @__PURE__ */ import_react.default.createElement("div", { className: "md:col-span-7 mx-card rounded-2xl p-4 flex flex-col justify-between gap-4" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "space-y-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "text-3xl" }, aktiv.emoji), /* @__PURE__ */ import_react.default.createElement("span", { className: "text-[11px] opacity-75" }, aktiv.spender)), /* @__PURE__ */ import_react.default.createElement("h3", { className: "text-lg font-extrabold" }, aktiv.titel), /* @__PURE__ */ import_react.default.createElement("p", { className: "text-sm leading-relaxed whitespace-pre-wrap" }, aktiv.inhalt)), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      "data-mx-kachel": "true",
      onClick: () => liesVor(aktiv),
      className: "rounded-xl bg-amber-400 text-zinc-950 px-4 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer shadow"
    },
    "\u{1F50A} Jetzt laut vorlesen"
  ), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: stoppeVorlesen,
      className: "mx-btn rounded-xl px-3 py-2.5 text-xs font-bold cursor-pointer"
    },
    "\u23F9\uFE0F Stopp"
  )), !aktiv.eingebaut && /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: () => void loescheSpende(aktiv),
      className: "mx-btn rounded-xl px-2.5 py-1.5 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
    },
    "\u{1F5D1}\uFE0F In Papierkorb"
  )))), tab === "wuenschen" && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-card rounded-2xl p-4 space-y-3 max-w-xl" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold text-sm" }, "\u2728 Pers\xF6nliches Mutmach-M\xE4rchen in deiner Muttersprache zaubern"), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("label", { className: "block text-[11px] opacity-75 mb-1" }, "Vorname des Kindes (optional)"), /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "text",
      value: kindName,
      onChange: (e) => setKindName(e.target.value),
      placeholder: "z. B. Mia, Emir, Bohdan\u2026",
      className: "mx-input w-full rounded-xl px-3 py-2 text-xs"
    }
  )), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("label", { className: "block text-[11px] opacity-75 mb-1" }, "Lieblingstier oder Held"), /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "text",
      value: lieblingsTier,
      onChange: (e) => setLieblingsTier(e.target.value),
      placeholder: "z. B. Hund Aro, Tigerente, Delfin\u2026",
      className: "mx-input w-full rounded-xl px-3 py-2 text-xs"
    }
  ))), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("label", { className: "block text-[11px] opacity-75 mb-1" }, "Muttersprache des Kindes"), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap gap-1.5" }, WUNSCH_SPRACHEN.map((sp) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: sp,
      type: "button",
      onClick: () => setWunschSprache(sp),
      className: `rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${wunschSprache === sp ? "bg-amber-400 text-zinc-950" : "mx-btn"}`
    },
    sp
  )))), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      "data-mx-kachel": "true",
      onClick: zaubereWunschMaerchen,
      className: "rounded-2xl bg-amber-400 text-zinc-950 px-5 py-3 text-sm font-extrabold cursor-pointer shadow"
    },
    "\u{1F9DA}\u2728 Jetzt Geschichte in ",
    wunschSprache,
    " erz\xE4hlen!"
  )), tab === "spenden" && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-card rounded-2xl p-4 space-y-3 max-w-xl" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold text-sm" }, "\u{1F49B} Spende eine eigene Vorlese-Geschichte f\xFCr die Lebenshilfe-Schatztruhe"), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "text",
      value: spendeTitel,
      onChange: (e) => setSpendeTitel(e.target.value),
      placeholder: "Titel deiner Geschichte\u2026",
      className: "mx-input rounded-xl px-3 py-2 text-xs"
    }
  ), /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "text",
      value: spendeVon,
      onChange: (e) => setSpendeVon(e.target.value),
      placeholder: "Dein Name / Widmung (z. B. Oma Helga)\u2026",
      className: "mx-input rounded-xl px-3 py-2 text-xs"
    }
  )), /* @__PURE__ */ import_react.default.createElement(
    "textarea",
    {
      rows: 5,
      value: spendeText,
      onChange: (e) => setSpendeText(e.target.value),
      placeholder: "Schreibe hier deine liebevolle Geschichte hinein\u2026",
      className: "mx-input w-full rounded-xl p-3 text-xs leading-relaxed"
    }
  ), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: () => void spendeEigeneGeschichte(),
      className: "rounded-2xl bg-amber-400 text-zinc-950 px-5 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer shadow"
    },
    "\u{1F49B} In die Schatztruhe legen"
  )));
}
