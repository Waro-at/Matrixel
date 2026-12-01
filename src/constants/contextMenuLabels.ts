import { isSupportedLanguageCode, translateKey } from '../i18n/translations';
export interface ContextMenuLabels { paste: string; copy: string; cut: string; selectAll: string; fixWord: string; quote: string; copySelection: string; copyMessage: string; }
export function getContextMenuLabels(language: string): ContextMenuLabels {
  const lang = isSupportedLanguageCode(language) ? language : 'de';
  return {
    paste: translateKey(lang, 'ctxMenu.paste'), copy: translateKey(lang, 'ctxMenu.copy'),
    cut: translateKey(lang, 'ctxMenu.cut'), selectAll: translateKey(lang, 'ctxMenu.selectAll'),
    fixWord: translateKey(lang, 'ctxMenu.fixWord'), quote: translateKey(lang, 'ctxMenu.quote'),
    copySelection: translateKey(lang, 'ctxMenu.copySelection'), copyMessage: translateKey(lang, 'ctxMenu.copyMessage'),
  };
}
