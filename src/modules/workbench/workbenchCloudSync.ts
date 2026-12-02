import { getSupabaseClient } from '../../supabase';
import { decryptTextWithStatusAsync, encryptTextIfActive } from '../../services/cryptoService';
import type { WorkbenchDatabase, WorkbenchProjectSummary } from './workbenchDb';

export const WB_VAULT_PREFIX = '__wb_vault__';
const CHUNK_CHARS = 180_000;

let activeCloudUid: string | null = null;

export function setWorkbenchCloudSyncUid(uid: string | null): void {
  activeCloudUid = uid && uid.trim() ? uid.trim() : null;
}

export function getWorkbenchCloudSyncUid(): string | null {
  return activeCloudUid;
}

export function isWorkbenchVaultRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(WB_VAULT_PREFIX);
}

function vaultRowId(projectId: string): string {
  const clean = (projectId || 'matrixel-core').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `${WB_VAULT_PREFIX}${clean}`;
}

async function compressStringToBase64(text: string): Promise<{ b64: string; codec: 'gzip' | 'raw' }> {
  try {
    if (typeof CompressionStream !== 'undefined') {
      const enc = new TextEncoder().encode(text);
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      void writer.write(enc);
      void writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return { b64: btoa(binary), codec: 'gzip' };
    }
  } catch {}
  const utf8 = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < utf8.length; i += 0x8000) {
    binary += String.fromCharCode(...utf8.subarray(i, i + 0x8000));
  }
  return { b64: btoa(binary), codec: 'raw' };
}

async function decompressBase64ToString(b64: string, codec: string): Promise<string> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (codec === 'gzip' && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    void writer.write(bytes);
    void writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new TextDecoder().decode(buf);
  }
  return new TextDecoder().decode(bytes);
}

export interface CloudWorkbenchMeta {
  projectId: string;
  projectName: string;
  chunkCount: number;
  fileCount: number;
  blockCount: number;
  updatedAt: number;
  codec: 'gzip' | 'raw';
  mobileModifiedPaths: string[];
}

export async function listCloudWorkbenchProjects(): Promise<WorkbenchProjectSummary[]> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid) return [];
  try {
    const { data, error } = await client
      .from('conversations')
      .select('id,updated_at,data')
      .eq('owner_id', uid)
      .like('id', `${WB_VAULT_PREFIX}%`);
    if (error || !Array.isArray(data)) return [];
    const out: WorkbenchProjectSummary[] = [];
    for (const row of data as Array<{ id: string; updated_at?: unknown; data?: Record<string, unknown> | null }>) {
      const d = row.data && typeof row.data === 'object' ? row.data : {};
      const pid = typeof d.projectId === 'string' ? d.projectId : row.id.slice(WB_VAULT_PREFIX.length);
      if (!pid) continue;
      out.push({
        projectId: pid,
        projectName: typeof d.projectName === 'string' && d.projectName ? d.projectName : (pid === 'matrixel-core' ? 'Matrixel' : pid),
        fileCount: typeof d.fileCount === 'number' ? d.fileCount : 0,
        blockCount: typeof d.blockCount === 'number' ? d.blockCount : 0,
        updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Number(row.updated_at) || 0,
        isCore: pid === 'matrixel-core',
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchCloudWorkbenchMeta(projectId: string): Promise<CloudWorkbenchMeta | null> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid) return null;
  try {
    const vid = vaultRowId(projectId);
    const { data, error } = await client
      .from('conversations')
      .select('id,updated_at,data')
      .eq('owner_id', uid)
      .eq('id', vid)
      .maybeSingle();
    if (error || !data) return null;
    const d = (data as any).data && typeof (data as any).data === 'object' ? (data as any).data : {};
    return {
      projectId: typeof d.projectId === 'string' ? d.projectId : projectId,
      projectName: typeof d.projectName === 'string' ? d.projectName : 'Matrixel',
      chunkCount: typeof d.chunkCount === 'number' ? d.chunkCount : 0,
      fileCount: typeof d.fileCount === 'number' ? d.fileCount : 0,
      blockCount: typeof d.blockCount === 'number' ? d.blockCount : 0,
      updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Number((data as any).updated_at) || 0,
      codec: d.codec === 'raw' ? 'raw' : 'gzip',
      mobileModifiedPaths: Array.isArray(d.mobileModifiedPaths) ? d.mobileModifiedPaths.filter((x: unknown) => typeof x === 'string') : [],
    };
  } catch {
    return null;
  }
}

export async function pushWorkbenchToCloud(
  projectId: string,
  db: WorkbenchDatabase,
  opts?: { mobileModifiedPaths?: string[] }
): Promise<{ ok: boolean; bytes?: number; chunks?: number; error?: string }> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid) return { ok: false, error: 'Kein aktiver Cloud-Sync verbunden.' };

  try {
    const latestSources = (db.sources || []).filter((s) => s.isLatest);
    const compactPayload: WorkbenchDatabase = {
      ...db,
      sources: latestSources,
      stenoBlocks: db.stenoBlocks || [],
      workLogMessages: (db.workLogMessages || []).slice(-25),
      updatedAt: db.updatedAt || Date.now(),
    };

    const jsonStr = JSON.stringify(compactPayload);
    const { b64, codec } = await compressStringToBase64(jsonStr);

    const chunks: string[] = [];
    for (let i = 0; i < b64.length; i += CHUNK_CHARS) {
      chunks.push(b64.slice(i, i + CHUNK_CHARS));
    }

    const vid = vaultRowId(projectId);
    const encryptedTitle = await encryptTextIfActive(`[Werkbank-Tresor] ${db.projectName || projectId}`);
    const now = compactPayload.updatedAt;

    const metaData: Record<string, unknown> = {
      isWbVault: true,
      projectId,
      projectName: db.projectName || (projectId === 'matrixel-core' ? 'Matrixel' : projectId),
      chunkCount: chunks.length,
      fileCount: latestSources.length,
      blockCount: (db.stenoBlocks || []).length,
      updatedAt: now,
      codec,
      mobileModifiedPaths: opts?.mobileModifiedPaths ?? [],
    };

    const { error: convErr } = await client.from('conversations').upsert(
      {
        id: vid,
        owner_id: uid,
        title: encryptedTitle,
        model: 'wb-vault',
        updated_at: now,
        data: metaData,
      },
      { onConflict: 'id' }
    );
    if (convErr) return { ok: false, error: convErr.message };

    const msgRows = [];
    for (let idx = 0; idx < chunks.length; idx++) {
      const encChunk = await encryptTextIfActive(chunks[idx]);
      msgRows.push({
        id: `${vid}__c${idx}`,
        conversation_id: vid,
        owner_id: uid,
        role: 'system',
        content: encChunk,
        timestamp: idx,
        data: { chunkIndex: idx },
      });
    }

    for (let i = 0; i < msgRows.length; i += 5) {
      const slice = msgRows.slice(i, i + 5);
      const { error: mErr } = await client.from('messages').upsert(slice, { onConflict: 'id' });
      if (mErr) return { ok: false, error: mErr.message };
    }

    // Alte überzählige Chunks aufräumen
    await client
      .from('messages')
      .delete()
      .eq('owner_id', uid)
      .eq('conversation_id', vid)
      .gte('timestamp', chunks.length);

    return { ok: true, bytes: b64.length, chunks: chunks.length };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function pullWorkbenchFromCloud(
  projectId: string
): Promise<{ db: WorkbenchDatabase; meta: CloudWorkbenchMeta } | null> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid) return null;

  try {
    const meta = await fetchCloudWorkbenchMeta(projectId);
    if (!meta || meta.chunkCount <= 0) return null;

    const vid = vaultRowId(projectId);
    const { data, error } = await client
      .from('messages')
      .select('id,content,timestamp')
      .eq('owner_id', uid)
      .eq('conversation_id', vid)
      .order('timestamp', { ascending: true });
    if (error || !Array.isArray(data) || data.length < meta.chunkCount) return null;

    const parts: string[] = [];
    for (let i = 0; i < meta.chunkCount; i++) {
      const row = data.find((r: any) => Number(r.timestamp) === i) || data[i];
      if (!row || typeof row.content !== 'string') return null;
      const dec = await decryptTextWithStatusAsync(row.content);
      if (dec.locked || !dec.text) return null;
      parts.push(dec.text);
    }

    const rawJson = await decompressBase64ToString(parts.join(''), meta.codec);
    const parsed = JSON.parse(rawJson) as WorkbenchDatabase;
    return { db: parsed, meta };
  } catch {
    return null;
  }
}

export async function deleteWorkbenchFromCloud(projectId: string): Promise<boolean> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid || !projectId || projectId === 'matrixel-core') return false;
  try {
    const vid = vaultRowId(projectId);
    await client.from('messages').delete().eq('owner_id', uid).eq('conversation_id', vid);
    await client.from('conversations').delete().eq('owner_id', uid).eq('id', vid);
    return true;
  } catch {
    return false;
  }
}

export async function syncConversationWorkbenchLinkToCloud(
  conversationId: string,
  link: { workbenchLinked: boolean; workbenchId?: string; workbenchBlockCount?: number }
): Promise<void> {
  const client = getSupabaseClient();
  const uid = activeCloudUid;
  if (!client || !uid || !conversationId) return;
  try {
    const { data: existing } = await client
      .from('conversations')
      .select('data')
      .eq('owner_id', uid)
      .eq('id', conversationId)
      .maybeSingle();
    if (!existing) return;
    const prevData = (existing as any).data && typeof (existing as any).data === 'object' ? (existing as any).data : {};
    const nextData: Record<string, unknown> = {
      ...prevData,
      workbenchLinked: link.workbenchLinked,
      workbenchId: link.workbenchLinked ? (link.workbenchId || 'matrixel-core') : null,
    };
    if (typeof link.workbenchBlockCount === 'number') {
      nextData.workbenchBlockCount = link.workbenchBlockCount;
    }
    await client
      .from('conversations')
      .update({ data: nextData, updated_at: Date.now() })
      .eq('owner_id', uid)
      .eq('id', conversationId);
  } catch {}
}
