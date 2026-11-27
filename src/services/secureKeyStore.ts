import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import type { CloudProviderId } from '../types/chat';

export type SecureKeyProvider = CloudProviderId | 'claude';

const KEY_PREFIX = 'matrixel_apikey_';

const CANONICAL_PROVIDERS: CloudProviderId[] = [
  'gemini',
  'anthropic',
  'openai',
  'openrouter',
  'mistral',
];

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function normalizeSecureProvider(provider: SecureKeyProvider): CloudProviderId {
  if (provider === 'claude') return 'anthropic';
  return provider;
}

function getStorageKey(provider: SecureKeyProvider): string {
  return `${KEY_PREFIX}${normalizeSecureProvider(provider)}`;
}

export async function getApiKey(provider: SecureKeyProvider): Promise<string | null> {
  if (!isNativeApp()) {
    return null;
  }
  try {
    const val = await SecureStorage.getItem(getStorageKey(provider));
    const trimmed = typeof val === 'string' ? val.trim() : '';
    return trimmed ? trimmed : null;
  } catch {
    return null;
  }
}

export async function setApiKey(provider: SecureKeyProvider, key: string): Promise<boolean> {
  if (!isNativeApp()) {
    return false;
  }
  const trimmed = key.trim();
  if (!trimmed) {
    return removeApiKey(provider);
  }
  try {
    await SecureStorage.setItem(getStorageKey(provider), trimmed);
    return true;
  } catch (err) {
    console.error('[secureKeyStore] setApiKey failed:', err);
    throw new Error('API-Schlüssel konnte nicht im sicheren Gerätespeicher abgelegt werden.');
  }
}

export async function removeApiKey(provider: SecureKeyProvider): Promise<boolean> {
  if (!isNativeApp()) {
    return false;
  }
  try {
    await SecureStorage.removeItem(getStorageKey(provider));
    return true;
  } catch {
    return false;
  }
}

export async function hasApiKey(provider: SecureKeyProvider): Promise<boolean> {
  const key = await getApiKey(provider);
  return Boolean(key);
}

export async function getAllProviderKeyStatuses(): Promise<Record<CloudProviderId, boolean>> {
  const empty: Record<CloudProviderId, boolean> = {
    gemini: false,
    openai: false,
    anthropic: false,
    openrouter: false,
    mistral: false,
  };

  if (!isNativeApp()) {
    return empty;
  }

  try {
    const entries = await Promise.all(
      CANONICAL_PROVIDERS.map(async (provider) => [provider, await hasApiKey(provider)] as const)
    );
    const result = { ...empty };
    for (const [provider, present] of entries) {
      result[provider] = present;
    }
    return result;
  } catch {
    return empty;
  }
}

export const getSecureKeyStoreStatus = getAllProviderKeyStatuses;
