import type { EaselArtworkThread } from './easelTypes';

export async function exportPortfolioStoryboardVideo(
  threads: EaselArtworkThread[],
  portfolioName: string,
  onProgress?: (pct: number) => void,
  opts?: { secondsPerSlide?: number; resolution?: '720p' | '1080p'; showSubtitles?: boolean }
): Promise<{ filename: string }> {
  const slides = threads
    .map((t) => {
      const v = t.versions.find((x) => x.version === t.activeVersion) ?? t.versions[t.versions.length - 1];
      return v ? { title: t.title, code: t.code, url: v.previewUrl } : null;
    })
    .filter((x): x is { title: string; code: string; url: string } => Boolean(x));
  if (!slides.length) throw new Error('Keine Bilder in dieser Mappe vorhanden.');

  const width = opts?.resolution === '720p' ? 1280 : 1920;
  const height = opts?.resolution === '720p' ? 720 : 1080;
  const sec = opts?.secondsPerSlide ?? 3.5;
  const subs = opts?.showSubtitles !== false;
  const fps = 30;

  const imgs = await Promise.all(slides.map((s) => new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = () => rej(new Error('Bildfehler')); im.src = s.url;
  })));

  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const mimes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const mime = mimes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
  const stream = canvas.captureStream(fps);
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 7_500_000 }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const done = new Promise<Blob>((r) => { rec.onstop = () => r(new Blob(chunks, { type: rec.mimeType || 'video/webm' })); });
  rec.start(200);

  const framesPer = Math.max(30, Math.round(sec * fps));
  const total = slides.length * framesPer;
  let cur = 0;

  for (let i = 0; i < slides.length; i++) {
    const im = imgs[i], next = imgs[i + 1] || null;
    for (let f = 0; f < framesPer; f++) {
      const t = f / framesPer;
      ctx.fillStyle = '#090b10'; ctx.fillRect(0, 0, width, height);
      const drawOne = (image: HTMLImageElement, al: number, z: number) => {
        ctx.save(); ctx.globalAlpha = al;
        ctx.filter = 'blur(26px) brightness(0.35)'; ctx.drawImage(image, -30, -30, width + 60, height + 60); ctx.filter = 'none';
        const sc = Math.min(width / image.width, height / image.height) * z;
        const dw = image.width * sc, dh = image.height * sc;
        ctx.drawImage(image, (width - dw) / 2, (height - dh) / 2, dw, dh);
        ctx.restore();
      };
      drawOne(im, 1, 1 + t * 0.08);
      if (next && t > 0.84) drawOne(next, (t - 0.84) / 0.16, 1);
      if (subs) {
        const bh = height === 1080 ? 70 : 50;
        ctx.fillStyle = 'rgba(8,10,16,0.68)'; ctx.fillRect(0, height - bh, width, bh);
        ctx.fillStyle = '#f8fafc'; ctx.font = `600 ${height === 1080 ? 25 : 18}px Inter, sans-serif`;
        ctx.textBaseline = 'middle'; ctx.fillText(`${slides[i].code} · ${slides[i].title.slice(0, 72)}`, 30, height - bh / 2);
      }
      cur++;
      if (onProgress && cur % 6 === 0) onProgress(Math.min(99, Math.round((cur / total) * 100)));
      await new Promise((r) => setTimeout(r, 1000 / fps));
    }
  }
  rec.stop();
  const blob = await done;
  onProgress?.(100);
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const filename = `${portfolioName.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '-').slice(0, 36) || 'Atelier'}-Film.${ext}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename };
}
