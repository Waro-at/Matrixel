import dgram from 'dgram';
import dns from 'dns/promises';
import http from 'http';
import net from 'net';
import os from 'os';

export function isAllowedLocalTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
    // Always block cloud link-local metadata endpoints
    if (host.startsWith('169.254.') || host.startsWith('fe80:')) {
      return false;
    }
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.fritz.box') ||
      host.endsWith('.home.arpa')
    ) {
      return true;
    }
    // RFC1918 private LAN & WireGuard/ZeroTier ranges
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    // RFC6598 CGNAT range used by Tailscale, NetBird, Headscale, and ZeroTier
    if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    // IPv6 Unique Local Addresses (ULA) used by WireGuard / Tailscale / NetBird / ZeroTier
    if (net.isIPv6(host) && (host.startsWith('fc') || host.startsWith('fd'))) return true;
    return false;
  } catch {
    return false;
  }
}

export function normalizeMacAddress(rawMac: unknown): string | null {
  if (typeof rawMac !== 'string') return null;
  const trimmed = rawMac.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[:-]/g, '');
  if (!/^[0-9a-fA-F]{12}$/.test(compact)) {
    return null;
  }
  return compact.match(/.{2}/g)!.join(':').toLowerCase();
}

export function getLanBroadcastAddresses(): string[] {
  const targets = new Set<string>(['255.255.255.255']);
  try {
    const interfaces = os.networkInterfaces();
    for (const entries of Object.values(interfaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family !== 'IPv4' || info.internal || !info.address || !info.netmask) continue;
        const ipParts = info.address.split('.').map((n) => Number.parseInt(n, 10));
        const maskParts = info.netmask.split('.').map((n) => Number.parseInt(n, 10));
        if (ipParts.length !== 4 || maskParts.length !== 4) continue;
        const broadcast = ipParts
          .map((oct, idx) => ((oct & maskParts[idx]!) | (~maskParts[idx]! & 0xff)) & 0xff)
          .join('.');
        if (broadcast && broadcast !== '127.255.255.255') {
          targets.add(broadcast);
        }
      }
    }
  } catch {
    // Fallback to global broadcast 255.255.255.255
  }
  return Array.from(targets);
}

export async function sendWakeOnLanMagicPacket(
  normalizedMac: string
): Promise<{ sent: boolean; targets: string[]; error?: string }> {
  const macBytes = Buffer.from(normalizedMac.replace(/:/g, ''), 'hex');
  if (macBytes.length !== 6) {
    return { sent: false, targets: [], error: 'Ungültige MAC-Adresse.' };
  }

  const magicPacket = Buffer.alloc(6 + 16 * 6, 0xff);
  for (let i = 0; i < 16; i += 1) {
    macBytes.copy(magicPacket, 6 + i * 6);
  }

  const broadcastTargets = getLanBroadcastAddresses();
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const delivered: string[] = [];
    let lastError: string | undefined;

    socket.once('error', (err) => {
      lastError = err.message;
      try {
        socket.close();
      } catch {
        // Ignore close errors
      }
      resolve({ sent: delivered.length > 0, targets: delivered, error: lastError });
    });

    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Broadcast nicht verfügbar';
      }

      let pending = broadcastTargets.length;
      if (pending === 0) {
        socket.close();
        resolve({ sent: false, targets: [], error: lastError || 'Kein Broadcast-Ziel gefunden.' });
        return;
      }

      for (const targetIp of broadcastTargets) {
        socket.send(magicPacket, 0, magicPacket.length, 9, targetIp, (err) => {
          if (err) {
            lastError = err.message;
          } else {
            delivered.push(`${targetIp}:9`);
          }
          pending -= 1;
          if (pending <= 0) {
            try {
              socket.close();
            } catch {
              // Ignore close errors
            }
            resolve({
              sent: delivered.length > 0,
              targets: delivered,
              ...(delivered.length === 0 && lastError ? { error: lastError } : {}),
            });
          }
        });
      }
    });
  });
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<URL | null> {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      return null;
    }
    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? null : parsed;
    }
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) return null;
    if (records.some((r) => isPrivateOrReservedIp(r.address))) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractReadableTextFromHtml(html: string, maxLen = 6000): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : '';
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const combined = title && !cleaned.startsWith(title) ? `${title}\n${cleaned}` : cleaned;
  return combined.slice(0, maxLen);
}

export async function fetchPublicUrlText(rawUrl: string): Promise<{ title: string; url: string; text: string } | null> {
  let currentUrl = await validateSafePublicUrl(rawUrl);
  if (!currentUrl) return null;

  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) MatrixelWebReader/1.0',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(8500),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      const resolved = new URL(loc, currentUrl).toString();
      currentUrl = await validateSafePublicUrl(resolved);
      if (!currentUrl) return null;
      continue;
    }

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      !contentType.includes('text/') &&
      !contentType.includes('application/json') &&
      !contentType.includes('application/xhtml') &&
      !contentType.includes('application/xml')
    ) {
      return null;
    }

    const rawBody = await res.text();
    const isHtml = contentType.includes('html') || rawBody.trimStart().startsWith('<');
    const extracted = isHtml
      ? extractReadableTextFromHtml(rawBody, 5500)
      : rawBody.replace(/\s+/g, ' ').trim().slice(0, 5500);
    if (!extracted || extracted.length < 40) return null;

    const firstLine = extracted.split('\n')[0]?.trim().slice(0, 100) || currentUrl.hostname;
    return {
      title: firstLine || currentUrl.hostname,
      url: currentUrl.toString(),
      text: extracted,
    };
  }
  return null;
}
