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
  default: () => TimerApp
});
module.exports = __toCommonJS(app_exports);
var import_react = __toESM(require("react"));
function TimerApp({ sdk }) {
  const [sekunden, setSekunden] = (0, import_react.useState)(() => sdk.data.lade("sekunden", 300));
  const [laeuft, setLaeuft] = (0, import_react.useState)(false);
  (0, import_react.useEffect)(() => {
    if (!laeuft) return;
    const id = setInterval(() => {
      setSekunden((s) => {
        if (s <= 1) {
          setLaeuft(false);
          sdk.ai.liesVor("Dein Matrixel Timer ist abgelaufen!");
          return 0;
        }
        return s - 1;
      });
    }, 1e3);
    return () => clearInterval(id);
  }, [laeuft, sdk]);
  const setzeZeit = (s) => {
    setLaeuft(false);
    setSekunden(s);
    sdk.data.speichere("sekunden", s);
  };
  const min = String(Math.floor(sekunden / 60)).padStart(2, "0");
  const sek = String(sekunden % 60).padStart(2, "0");
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "h-full flex flex-col items-center justify-center gap-5 p-6" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "text-6xl font-mono font-bold tracking-wider" }, min, ":", sek), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex flex-wrap items-center justify-center gap-2" }, [
    { label: "1 Min", s: 60 },
    { label: "5 Min", s: 300 },
    { label: "10 Min", s: 600 },
    { label: "25 Min", s: 1500 }
  ].map((p) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: p.s,
      type: "button",
      onClick: () => setzeZeit(p.s),
      className: "mx-btn px-3 py-1.5 text-xs cursor-pointer"
    },
    p.label
  ))), /* @__PURE__ */ import_react.default.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      "data-variant": "primary",
      onClick: () => setLaeuft((v) => !v),
      disabled: sekunden === 0,
      className: "mx-btn px-5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-40"
    },
    laeuft ? "\u23F8\uFE0F Pause" : "\u25B6\uFE0F Start"
  ), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      onClick: () => setzeZeit(300),
      className: "mx-btn px-4 py-2 text-sm cursor-pointer"
    },
    "\u21BA Reset"
  )));
}
