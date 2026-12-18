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
  default: () => TigerentenStimmeApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
const SPRACHEN = [
  { id: "de", label: "Deutsch", flag: "\u{1F1E6}\u{1F1F9}", bcp47: "de-DE" },
  { id: "tr", label: "T\xFCrk\xE7e", flag: "\u{1F1F9}\u{1F1F7}", bcp47: "tr-TR" },
  { id: "uk", label: "\u0423\u043A\u0440\u0430\u0457\u043D\u0441\u044C\u043A\u0430", flag: "\u{1F1FA}\u{1F1E6}", bcp47: "uk-UA" },
  { id: "hr", label: "Hrvatski / BKS", flag: "\u{1F1ED}\u{1F1F7}", bcp47: "hr-HR" },
  { id: "ar", label: "\u0627\u0644\u0639\u0631\u0628\u064A\u0629", flag: "\u{1F1F8}\u{1F1E6}", bcp47: "ar-SA" },
  { id: "en", label: "English", flag: "\u{1F1EC}\u{1F1E7}", bcp47: "en-US" }
];
const STANDARD_KACHELN = [
  {
    id: "durst",
    emoji: "\u{1F4A7}",
    farbe: "border-sky-400/50 bg-sky-500/15",
    texte: {
      de: "Ich habe Durst, bitte etwas trinken.",
      en: "I am thirsty, may I have a drink please?",
      tr: "Susad\u0131m, l\xFCtfen biraz su verir misin?",
      uk: "\u042F \u0445\u043E\u0447\u0443 \u043F\u0438\u0442\u0438, \u0434\u0430\u0439\u0442\u0435 \u0432\u043E\u0434\u0438\u0447\u043A\u0438, \u0431\u0443\u0434\u044C \u043B\u0430\u0441\u043A\u0430.",
      hr: "\u017Dedan sam, molim te malo vode.",
      ar: "\u0623\u0646\u0627 \u0639\u0637\u0634\u0627\u0646\u060C \u0623\u0631\u064A\u062F \u0623\u0646 \u0623\u0634\u0631\u0628 \u0645\u0646 \u0641\u0636\u0644\u0643."
    }
  },
  {
    id: "hunger",
    emoji: "\u{1F34E}",
    farbe: "border-emerald-400/50 bg-emerald-500/15",
    texte: {
      de: "Ich habe Hunger.",
      en: "I am hungry.",
      tr: "Karn\u0131m ac\u0131kt\u0131.",
      uk: "\u042F \u0433\u043E\u043B\u043E\u0434\u043D\u0438\u0439, \u0445\u043E\u0447\u0443 \u0457\u0441\u0442\u0438.",
      hr: "Gladan sam.",
      ar: "\u0623\u0646\u0627 \u062C\u0627\u0626\u0639."
    }
  },
  {
    id: "umarmen",
    emoji: "\u{1F917}",
    farbe: "border-pink-400/50 bg-pink-500/15",
    texte: {
      de: "Bitte nimm mich lieb in den Arm!",
      en: "Please give me a warm hug!",
      tr: "L\xFCtfen bana sevgiyle sar\u0131l!",
      uk: "\u041E\u0431\u0456\u0439\u043C\u0438 \u043C\u0435\u043D\u0435 \u043C\u0456\u0446\u043D\u043E, \u0431\u0443\u0434\u044C \u043B\u0430\u0441\u043A\u0430!",
      hr: "Molim te, zagrli me toplo!",
      ar: "\u0623\u0631\u062C\u0648\u0643 \u0627\u062D\u0636\u0646\u064A \u0628\u062D\u0646\u0627\u0646!"
    }
  },
  {
    id: "schmerz",
    emoji: "\u2764\uFE0F\u200D\u{1FA79}",
    farbe: "border-rose-400/60 bg-rose-500/20",
    texte: {
      de: "Mir tut etwas weh, bitte schau nach mir.",
      en: "Something hurts, please check on me.",
      tr: "Bir yerim a\u011Fr\u0131yor, l\xFCtfen bana bak.",
      uk: "\u041C\u0435\u043D\u0456 \u0449\u043E\u0441\u044C \u0431\u043E\u043B\u0438\u0442\u044C, \u0434\u043E\u043F\u043E\u043C\u043E\u0436\u0456\u0442\u044C \u043C\u0435\u043D\u0456.",
      hr: "Ne\u0161to me boli, molim te pomozi mi.",
      ar: "\u0647\u0646\u0627\u0643 \u0634\u064A\u0621 \u064A\u0624\u0644\u0645\u0646\u064A\u060C \u0633\u0627\u0639\u062F\u0646\u064A \u0645\u0646 \u0641\u0636\u0644\u0643."
    }
  },
  {
    id: "klo",
    emoji: "\u{1F6BB}",
    farbe: "border-indigo-400/50 bg-indigo-500/15",
    texte: {
      de: "Ich muss bitte auf die Toilette.",
      en: "I need to use the bathroom please.",
      tr: "Tuvalete gitmem gerekiyor l\xFCtfen.",
      uk: "\u041C\u0435\u043D\u0456 \u043F\u043E\u0442\u0440\u0456\u0431\u043D\u043E \u0432 \u0442\u0443\u0430\u043B\u0435\u0442, \u0431\u0443\u0434\u044C \u043B\u0430\u0441\u043A\u0430.",
      hr: "Moram na WC, molim te.",
      ar: "\u0623\u062D\u062A\u0627\u062C \u0627\u0644\u0630\u0647\u0627\u0628 \u0625\u0644\u0649 \u0627\u0644\u062D\u0645\u0627\u0645 \u0645\u0646 \u0641\u0636\u0644\u0643."
    }
  },
  {
    id: "kaltwarm",
    emoji: "\u{1F9E3}",
    farbe: "border-amber-400/50 bg-amber-500/15",
    texte: {
      de: "Bitte deck mich zu, mir ist k\xFChl.",
      en: "I feel cold, a blanket please.",
      tr: "\xDC\u015F\xFCd\xFCm, l\xFCtfen \xFCst\xFCm\xFC \xF6rt.",
      uk: "\u041C\u0435\u043D\u0456 \u0445\u043E\u043B\u043E\u0434\u043D\u043E, \u0432\u043A\u0440\u0438\u0439\u0442\u0435 \u043C\u0435\u043D\u0435, \u0431\u0443\u0434\u044C \u043B\u0430\u0441\u043A\u0430.",
      hr: "Hladno mi je, molim te pokrij me.",
      ar: "\u0623\u0634\u0639\u0631 \u0628\u0627\u0644\u0628\u0631\u062F\u060C \u063A\u0637\u0651\u0646\u064A \u0645\u0646 \u0641\u0636\u0644\u0643."
    }
  },
  {
    id: "ja",
    emoji: "\u2705",
    farbe: "border-lime-400/60 bg-lime-500/20",
    texte: {
      de: "Ja, sehr gerne!",
      en: "Yes, please!",
      tr: "Evet, \xE7ok isterim!",
      uk: "\u0422\u0430\u043A, \u0434\u0443\u0436\u0435 \u0445\u043E\u0447\u0443!",
      hr: "Da, mo\u017Ee rado!",
      ar: "\u0646\u0639\u0645\u060C \u0628\u0643\u0644 \u0633\u0631\u0648\u0631!"
    }
  },
  {
    id: "nein",
    emoji: "\u{1F6D1}",
    farbe: "border-orange-400/60 bg-orange-500/20",
    texte: {
      de: "Nein danke, jetzt bitte Pause.",
      en: "No thank you, I need a break now.",
      tr: "Hay\u0131r te\u015Fekk\xFCrler, \u015Fimdi dinlenmek istiyorum.",
      uk: "\u041D\u0456, \u0434\u044F\u043A\u0443\u044E, \u044F \u0445\u043E\u0447\u0443 \u043F\u0435\u0440\u0435\u043F\u043E\u0447\u0438\u0442\u0438.",
      hr: "Ne hvala, trebam malu pauzu.",
      ar: "\u0644\u0627 \u0634\u0643\u0631\u0627\u064B\u060C \u0623\u0631\u064A\u062F \u0627\u0633\u062A\u0631\u0627\u062D\u0629 \u0627\u0644\u0622\u0646."
    }
  },
  {
    id: "geschichte",
    emoji: "\u{1F9DA}",
    farbe: "border-purple-400/50 bg-purple-500/15",
    texte: {
      de: "Bitte erz\xE4hl mir eine sch\xF6ne Geschichte!",
      en: "Please tell me a lovely story!",
      tr: "L\xFCtfen bana g\xFCzel bir masal anlat!",
      uk: "\u0420\u043E\u0437\u043A\u0430\u0436\u0438 \u043C\u0435\u043D\u0456 \u0433\u0430\u0440\u043D\u0443 \u043A\u0430\u0437\u043A\u0443, \u0431\u0443\u0434\u044C \u043B\u0430\u0441\u043A\u0430!",
      hr: "Molim te, ispri\u010Daj mi lijepu pri\u010Du!",
      ar: "\u0627\u062D\u0643\u0650 \u0644\u064A \u0642\u0635\u0629 \u062C\u0645\u064A\u0644\u0629 \u0645\u0646 \u0641\u0636\u0644\u0643!"
    }
  }
];
function sprichInMuttersprache(text, bcp47, fallbackFn) {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bcp47;
      u.rate = 0.94;
      const voices = window.speechSynthesis.getVoices();
      const passend = voices.find((v) => v.lang.toLowerCase().startsWith(bcp47.slice(0, 2).toLowerCase()));
      if (passend) u.voice = passend;
      window.speechSynthesis.speak(u);
      return;
    } catch {
    }
  }
  fallbackFn(text);
}
function TigerentenStimmeApp({ sdk }) {
  const [spracheId, setSpracheId] = (0, import_react.useState)(
    () => sdk.data.lade("sprache", "de")
  );
  const [zuletztGesagt, setZuletztGesagt] = (0, import_react.useState)(null);
  const [eigeneSaetze, setEigeneSaetze] = (0, import_react.useState)([]);
  const [neuerText, setNeuerText] = (0, import_react.useState)("");
  (0, import_react.useEffect)(() => {
    const lade = () => {
      const list = sdk.data.ladeGemeinsam("eigeneSaetze", []);
      if (Array.isArray(list)) setEigeneSaetze(list);
    };
    lade();
    return sdk.data.abonniere("eigeneSaetze", lade, true);
  }, [sdk]);
  const aktiveSprache = SPRACHEN.find((s) => s.id === spracheId) || SPRACHEN[0];
  const waehleSprache = (id) => {
    setSpracheId(id);
    sdk.data.speichere("sprache", id);
  };
  const sprecheKachel = (k) => {
    const mutter = k.texte[spracheId] || k.texte.de;
    setZuletztGesagt({ mutter, deutsch: k.texte.de, emoji: k.emoji });
    sprichInMuttersprache(mutter, aktiveSprache.bcp47, sdk.ai.liesVor);
  };
  const speichereEigenenSatz = async () => {
    const clean = neuerText.trim();
    if (!clean) return;
    const neu = [...eigeneSaetze, { id: `own-${Date.now()}`, emoji: "\u{1F49B}", text: clean }];
    setEigeneSaetze(neu);
    setNeuerText("");
    sdk.data.speichereGemeinsam("eigeneSaetze", neu);
  };
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "h-full flex flex-col gap-3 p-4 overflow-y-auto select-none" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold text-sm flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "text-xl" }, "\u{1F42F}\u{1F5E3}\uFE0F"), /* @__PURE__ */ import_react.default.createElement("span", null, "Meine Stimme \xB7 0 \u20AC Offline in deiner Muttersprache")), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center gap-1.5" }, SPRACHEN.map((sp) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: sp.id,
      type: "button",
      onClick: () => waehleSprache(sp.id),
      className: `rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer transition border ${spracheId === sp.id ? "bg-amber-400 text-zinc-950 border-amber-300 shadow" : "mx-btn opacity-80 hover:opacity-100"}`
    },
    sp.flag,
    " ",
    sp.label
  )))), zuletztGesagt && /* @__PURE__ */ import_react.default.createElement("div", { className: "mx-card rounded-2xl p-3.5 border-2 border-amber-400/60 flex items-center justify-between gap-3" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-3" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "text-4xl" }, zuletztGesagt.emoji), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-base sm:text-lg font-extrabold" }, zuletztGesagt.mutter), spracheId !== "de" && /* @__PURE__ */ import_react.default.createElement("div", { className: "text-xs opacity-75 mt-0.5" }, "\u{1F1E6}\u{1F1F9} F\xFCr Betreuer/in: ", /* @__PURE__ */ import_react.default.createElement("b", null, zuletztGesagt.deutsch)))), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: () => sprichInMuttersprache(zuletztGesagt.mutter, aktiveSprache.bcp47, sdk.ai.liesVor),
      className: "mx-btn px-3 py-2 rounded-xl font-bold text-xs cursor-pointer shrink-0"
    },
    "\u{1F50A} Nochmal"
  )), /* @__PURE__ */ import_react.default.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" }, STANDARD_KACHELN.map((k) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: k.id,
      type: "button",
      "data-mx-kachel": "true",
      onClick: () => sprecheKachel(k),
      className: `rounded-2xl border-2 p-4 text-left transition-transform active:scale-95 hover:scale-[1.01] cursor-pointer flex items-center gap-3.5 min-h-[86px] ${k.farbe}`
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "text-4xl shrink-0" }, k.emoji),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "font-bold text-sm sm:text-base leading-snug" }, k.texte[spracheId]), spracheId !== "de" && /* @__PURE__ */ import_react.default.createElement("div", { className: "text-[11px] opacity-70 mt-0.5 truncate" }, k.texte.de))
  )), eigeneSaetze.map((eig) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: eig.id,
      type: "button",
      "data-mx-kachel": "true",
      onClick: () => {
        setZuletztGesagt({ mutter: eig.text, deutsch: eig.text, emoji: eig.emoji });
        sprichInMuttersprache(eig.text, aktiveSprache.bcp47, sdk.ai.liesVor);
      },
      className: "rounded-2xl border-2 border-amber-400/50 bg-amber-500/10 p-4 text-left cursor-pointer flex items-center gap-3 min-h-[86px]"
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "text-3xl shrink-0" }, eig.emoji),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "font-bold text-sm sm:text-base" }, eig.text)
  ))), /* @__PURE__ */ import_react.default.createElement("div", { className: "mt-auto pt-2 flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "text",
      value: neuerText,
      onChange: (e) => setNeuerText(e.target.value),
      placeholder: "Eigenen wichtigen Satz hinzuf\xFCgen (z. B. Bitte Musik anmachen)\u2026",
      className: "mx-input flex-1 rounded-xl px-3 py-2 text-xs"
    }
  ), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: () => void speichereEigenenSatz(),
      className: "mx-btn rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
    },
    "\u2795 Speichern"
  )));
}
