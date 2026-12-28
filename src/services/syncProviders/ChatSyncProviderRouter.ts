import { getSupabaseConfigInfo } from '../../supabase';
import type { IChatSyncProvider } from './IChatSyncProvider';
import { MxCoreDaemonSyncBridgeProvider } from './MxCoreDaemonSyncBridgeProvider';
import { SupabaseExternalSyncProvider } from './SupabaseExternalSyncProvider';

export class ChatSyncProviderRouter {
  private readonly blockSyncProvider = new MxCoreDaemonSyncBridgeProvider();
  private readonly externalSupabaseProvider = new SupabaseExternalSyncProvider();

  public isLocalBlockSyncEndpoint(url?: string): boolean {
    const raw = (url ?? getSupabaseConfigInfo().url ?? '').trim().toLowerCase();
    if (!raw) return false;
    if (raw.includes('.supabase.co') || raw.includes('.supabase.in')) {
      return false;
    }
    return raw.startsWith('http://') || raw.startsWith('https://');
  }

  public getBlockSyncProvider(): MxCoreDaemonSyncBridgeProvider {
    return this.blockSyncProvider;
  }

  public resolveActiveProvider(urlOverride?: string): IChatSyncProvider {
    return this.isLocalBlockSyncEndpoint(urlOverride)
      ? this.blockSyncProvider
      : this.externalSupabaseProvider;
  }
}

export const defaultChatSyncProviderRouter = new ChatSyncProviderRouter();
