import type { ChatMessage, CustomCloudModelEntry, EngineProfile } from '../types/chat';

export const MATRIXEL_LOGO_PATH = '/avatars/matrixel.png';
export const DEFAULT_USER_NAME = 'Nutzer';
export const DEFAULT_USER_AVATAR = '/avatars/eule.png';
export const DEFAULT_SHOW_CHAT_AVATARS = true;
export const USER_PROFILE_STORAGE_KEY = 'matrixel.userProfile.v1';
export const MATRIXEL_DEVICE_ID_STORAGE_KEY = 'matrixel_device_id';

const DEVICE_ID_HEX_CHARS = '0123456789ABCDEF';

export function isValidMatrixelDeviceId(raw?: string | null): raw is string {
  return typeof raw === 'string' && /^MX-[0-9A-Z]{4}$/.test(raw.trim());
}

/**
 * Erzeugt beim ersten App-Start automatisch eine eindeutige, persistente 4-stellige
 * Hex-/Alphanumerische Geräte-Kennung in localStorage unter `matrixel_device_id`
 * im Format `MX-XXXX` (z. B. `MX-7F3A`).
 */
export function getOrCreateMatrixelDeviceId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(MATRIXEL_DEVICE_ID_STORAGE_KEY)?.trim().toUpperCase();
      if (isValidMatrixelDeviceId(existing)) {
        return existing;
      }
    } catch {
      // Ignore localStorage read errors
    }
  }

  let code = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i++) {
      code += DEVICE_ID_HEX_CHARS[bytes[i]! % DEVICE_ID_HEX_CHARS.length];
    }
  } else {
    for (let i = 0; i < 4; i++) {
      code += DEVICE_ID_HEX_CHARS[Math.floor(Math.random() * DEVICE_ID_HEX_CHARS.length)];
    }
  }

  const deviceId = `MX-${code}`;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MATRIXEL_DEVICE_ID_STORAGE_KEY, deviceId);
    } catch {
      // Ignore localStorage quota errors
    }
  }
  return deviceId;
}

export interface CosmosAvatarOption {
  id: string;
  label: string;
  path: string;
}

export const COSMOS_AVATARS: CosmosAvatarOption[] = [
  { id: 'eule', label: 'Kristall-Eule', path: '/avatars/eule.png' },
  { id: 'fuchs', label: 'Kupferfuchs', path: '/avatars/fuchs.png' },
  { id: 'frosch', label: 'Smaragd-Frosch', path: '/avatars/frosch.png' },
  { id: 'katze', label: 'Sternen-Katze', path: '/avatars/katze.png' },
  { id: 'wolf', label: 'Cyber-Wolf', path: '/avatars/wolf.png' },
  { id: 'drache', label: 'Wissens-Drache', path: '/avatars/drache.png' },
  { id: 'loewe', label: 'Sonnen-Löwe', path: '/avatars/loewe.png' },
  { id: 'baer', label: 'Kosmos-Bär', path: '/avatars/baer.png' },
  { id: 'fisch', label: 'Sternbild-Fisch', path: '/avatars/fisch.png' },
  { id: 'stier', label: 'Sternbild-Stier', path: '/avatars/stier.png' },
  { id: 'pferd', label: 'Sternbild-Pferd', path: '/avatars/pferd.png' },
];

export interface LocalUserProfile {
  userName: string;
  userAvatar: string;
  showChatAvatars: boolean;
}

export function sanitizeUserName(raw?: string): string {
  const cleaned = (raw ?? '').trim().slice(0, 48);
  return cleaned || DEFAULT_USER_NAME;
}

export function isValidAvatarSource(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/avatars/') && trimmed.endsWith('.png')) return true;
  if (trimmed.startsWith('data:image/') && trimmed.length <= 45000) return true;
  return false;
}

export function loadLocalUserProfile(): LocalUserProfile {
  try {
    const raw = localStorage.getItem(USER_PROFILE_STORAGE_KEY);
    if (!raw) {
      return {
        userName: DEFAULT_USER_NAME,
        userAvatar: DEFAULT_USER_AVATAR,
        showChatAvatars: DEFAULT_SHOW_CHAT_AVATARS,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalUserProfile>;
    return {
      userName: sanitizeUserName(parsed.userName),
      userAvatar: isValidAvatarSource(parsed.userAvatar)
        ? String(parsed.userAvatar)
        : DEFAULT_USER_AVATAR,
      showChatAvatars:
        typeof parsed.showChatAvatars === 'boolean'
          ? parsed.showChatAvatars
          : DEFAULT_SHOW_CHAT_AVATARS,
    };
  } catch {
    return {
      userName: DEFAULT_USER_NAME,
      userAvatar: DEFAULT_USER_AVATAR,
      showChatAvatars: DEFAULT_SHOW_CHAT_AVATARS,
    };
  }
}

export function saveLocalUserProfile(profile: LocalUserProfile): LocalUserProfile {
  const clean: LocalUserProfile = {
    userName: sanitizeUserName(profile.userName),
    userAvatar: isValidAvatarSource(profile.userAvatar)
      ? profile.userAvatar
      : DEFAULT_USER_AVATAR,
    showChatAvatars:
      typeof profile.showChatAvatars === 'boolean'
        ? profile.showChatAvatars
        : DEFAULT_SHOW_CHAT_AVATARS,
  };
  try {
    localStorage.setItem(USER_PROFILE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore localStorage quota errors gracefully
  }
  return clean;
}

/**
 * Resizes and center-crops any uploaded image file to 128x128px JPEG Data URL
 * so it remains lightweight for both localStorage and Firestore sync.
 */
export async function resizeAvatarImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bild konnte nicht geladen werden.'));
      el.src = objectUrl;
    });

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas-Kontext nicht verfügbar.');
    }

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    const side = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.floor((img.width - side) / 2));
    const sy = Math.max(0, Math.floor((img.height - side) / 2));
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

    for (const quality of [0.84, 0.72, 0.58, 0.45]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 40000) {
        return dataUrl;
      }
    }
    return canvas.toDataURL('image/jpeg', 0.4);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function resolveModelProviderAndName(
  profile: Pick<EngineProfile, 'id' | 'name' | 'provider'>,
  rawModelId: string,
  _customCloudModels?: CustomCloudModelEntry[]
): { modelProvider: string; modelName: string } {
  const trimmedModel = (rawModelId || '').trim();
  if (profile.provider === 'gemini') {
    const colonIdx = trimmedModel.indexOf(':');
    if (colonIdx > 0) {
      const prefix = trimmedModel.slice(0, colonIdx).toLowerCase();
      const innerModel = trimmedModel.slice(colonIdx + 1).trim();
      if (prefix === 'anthropic') {
        return { modelProvider: 'claude', modelName: innerModel };
      }
      if (
        prefix === 'openai' ||
        prefix === 'openrouter' ||
        prefix === 'mistral' ||
        prefix === 'gemini'
      ) {
        return { modelProvider: prefix, modelName: innerModel };
      }
    }
    return { modelProvider: 'gemini', modelName: trimmedModel || 'gemini-3.1-flash-lite' };
  }

  if (profile.provider === 'ollama') {
    return { modelProvider: 'ollama', modelName: trimmedModel };
  }

  const lowerId = profile.id.toLowerCase();
  const lowerName = profile.name.toLowerCase();
  if (lowerId.includes('lmstudio') || lowerName.includes('lm studio')) {
    return { modelProvider: 'lmstudio', modelName: trimmedModel };
  }
  return { modelProvider: 'lokal', modelName: trimmedModel };
}

export function getProviderDisplayMeta(
  rawProvider?: string,
  modelLabel?: string
): { icon: string; label: string } {
  let key = (rawProvider || '').trim().toLowerCase();

  if (!key && modelLabel) {
    const m = modelLabel.trim().toLowerCase();
    if (m.startsWith('anthropic:') || m.includes('claude')) key = 'claude';
    else if (m.startsWith('openai:') || m.includes('gpt-') || /^o[134]/.test(m) || m.includes('openai')) key = 'openai';
    else if (m.startsWith('mistral:') || m.includes('mistral')) key = 'mistral';
    else if (m.startsWith('openrouter:') || m.includes('openrouter')) key = 'openrouter';
    else if (m.startsWith('gemini-') || m.includes('gemini')) key = 'gemini';
    else if (m.includes('lm studio') || m.includes('lmstudio')) key = 'lmstudio';
    else if (m.includes('ollama') || m.includes(':')) key = 'ollama';
  }

  switch (key) {
    case 'gemini':
      return { icon: '✨', label: 'Gemini' };
    case 'claude':
    case 'anthropic':
      return { icon: '🧡', label: 'Claude' };
    case 'ollama':
      return { icon: '🦙', label: 'Ollama' };
    case 'openai':
      return { icon: '⚡', label: 'OpenAI' };
    case 'mistral':
      return { icon: '🌬️', label: 'Mistral' };
    case 'openrouter':
      return { icon: '🌐', label: 'OpenRouter' };
    case 'lmstudio':
      return { icon: '💻', label: 'LM Studio' };
    case 'lokal':
      return { icon: '💻', label: 'Lokal' };
    default:
      return { icon: '✨', label: 'KI' };
  }
}

export function resolveAssistantSenderInfo(
  profile: Pick<EngineProfile, 'id' | 'name' | 'provider'>,
  rawModelId: string,
  customCloudModels?: CustomCloudModelEntry[]
): {
  senderName: string;
  senderAvatar: string;
  modelProvider: string;
  modelName: string;
} {
  const { modelProvider, modelName } = resolveModelProviderAndName(
    profile,
    rawModelId,
    customCloudModels
  );
  const meta = getProviderDisplayMeta(modelProvider, rawModelId);
  return {
    senderName: `Matrixel • ${meta.label}`,
    senderAvatar: MATRIXEL_LOGO_PATH,
    modelProvider,
    modelName,
  };
}

export function formatAssistantHeaderLabel(msg: ChatMessage): string {
  const meta = getProviderDisplayMeta(
    msg.modelProvider,
    msg.modelLabel || msg.modelName || msg.senderName
  );
  const rawModel = (msg.modelName || msg.modelLabel || '').trim();
  const displayModel = rawModel.includes(':') && (
    rawModel.startsWith('anthropic:') ||
    rawModel.startsWith('openai:') ||
    rawModel.startsWith('mistral:') ||
    rawModel.startsWith('openrouter:') ||
    rawModel.startsWith('gemini:')
  )
    ? rawModel.slice(rawModel.indexOf(':') + 1)
    : rawModel;

  if (displayModel) {
    return `${meta.icon} Matrixel (${meta.label} • ${displayModel})`;
  }
  if (msg.senderName?.trim()) {
    return `${meta.icon} ${msg.senderName.trim()}`;
  }
  return `${meta.icon} Matrixel (${meta.label})`;
}

export function formatConferenceParticipantTag(msg: ChatMessage): string {
  if (msg.role === 'user') {
    const clean = (msg.senderName || '').replace(/[\[\]]/g, '').trim() || DEFAULT_USER_NAME;
    const devId = (msg.senderDeviceId || '').replace(/[\[\]]/g, '').trim();
    if (devId && !clean.includes(devId)) {
      return `${clean} (${devId})`;
    }
    return clean;
  }
  const meta = getProviderDisplayMeta(
    msg.modelProvider,
    msg.modelLabel || msg.modelName || msg.senderName
  );
  const rawModel = (msg.modelName || msg.modelLabel || '').trim();
  const cleanModel = rawModel.includes(':') && (
    rawModel.startsWith('anthropic:') ||
    rawModel.startsWith('openai:') ||
    rawModel.startsWith('mistral:') ||
    rawModel.startsWith('openrouter:') ||
    rawModel.startsWith('gemini:')
  )
    ? rawModel.slice(rawModel.indexOf(':') + 1).trim()
    : rawModel;

  if (meta.label && meta.label !== 'KI') {
    if (cleanModel && cleanModel.toLowerCase() !== meta.label.toLowerCase()) {
      return `KI ${meta.label} • ${cleanModel}`;
    }
    return `KI ${meta.label}`;
  }
  if (cleanModel) {
    return `KI ${cleanModel}`;
  }
  const fallback = (msg.senderName || '').replace(/[\[\]]/g, '').trim();
  if (fallback) {
    return fallback.toLowerCase().startsWith('ki ') ? fallback : `KI ${fallback}`;
  }
  return 'KI Matrixel';
}

/**
 * Entfernt führende sowie versehentlich gestapelte `[KI ...]:`- bzw. `[Matrixel ...]:`-Präfixe,
 * die Sprachmodelle gelegentlich aus dem Mehr-KI-Konferenzverlauf kopieren.
 */
export function stripLeadingAssistantPrefixes(text: string): string {
  if (!text) return text;
  let cleaned = text.replace(
    /^(?:\s*(?:\[(?:KI\s+[^\]]+|Matrixel(?:\s*[•(][^\]]+)?)\]|KI\s+(?:Gemini|Claude|OpenAI|Mistral|OpenRouter|Ollama|LM Studio|Lokal|Matrixel)(?:\s*[•(][^:\n\]]{1,64}\)?))\s*:\s*)+/i,
    ''
  );
  cleaned = cleaned.replace(
    /(<\/think>\s*)(?:\[(?:KI\s+[^\]]+|Matrixel(?:\s*[•(][^\]]+)?)\]\s*:\s*)+/i,
    '$1'
  );
  return cleaned;
}

