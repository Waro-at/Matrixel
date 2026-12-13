import { Capacitor } from '@capacitor/core';
import { MatrixelMedia } from './exportFile';

interface MatrixelMediaClipboardPlugin {
  copyText(options: { text: string }): Promise<{ ok: boolean }>;
}

const MatrixelMediaClip = MatrixelMedia as unknown as MatrixelMediaClipboardPlugin;

export async function copyTextReliable(text: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await MatrixelMediaClip.copyText({ text });
      return;
    } catch {
      // Fallback to Web Clipboard below
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback to hidden textarea below
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}
