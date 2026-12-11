export type ImageCompressionMode = 'ai-optimal' | 'ultra-save' | 'original';

const STORAGE_KEY = 'matrixel_image_compression_mode_v1';
const EVENT_NAME = 'matrixel:image-compression-mode-changed';

export interface ImageCompressionResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  width: number;
  height: number;
  mode: ImageCompressionMode;
}

export function getImageCompressionMode(): ImageCompressionMode {
  if (typeof window === 'undefined') return 'ai-optimal';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'ai-optimal' || raw === 'ultra-save' || raw === 'original') return raw;
  } catch {
    // ignore
  }
  return 'ai-optimal';
}

export function setImageCompressionMode(mode: ImageCompressionMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: mode }));
  } catch {
    // ignore
  }
}

export function subscribeImageCompressionMode(cb: (mode: ImageCompressionMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(getImageCompressionMode());
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export async function compressImageFileForAi(
  inputFile: File,
  overrideMode?: ImageCompressionMode
): Promise<ImageCompressionResult> {
  const mode = overrideMode ?? getImageCompressionMode();
  const originalBytes = inputFile.size;

  if (
    mode === 'original' ||
    !inputFile.type.startsWith('image/') ||
    inputFile.type === 'image/svg+xml' ||
    inputFile.type === 'image/gif'
  ) {
    return {
      file: inputFile,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      width: 0,
      height: 0,
      mode,
    };
  }

  const maxDim = mode === 'ai-optimal' ? 1600 : 1024;
  const quality = mode === 'ai-optimal' ? 0.84 : 0.74;

  return new Promise<ImageCompressionResult>((resolve) => {
    const url = URL.createObjectURL(inputFile);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;

      if (w <= maxDim && h <= maxDim && originalBytes < 140 * 1024) {
        resolve({
          file: inputFile,
          originalBytes,
          compressedBytes: originalBytes,
          savedPercent: 0,
          width: w,
          height: h,
          mode,
        });
        return;
      }

      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({
          file: inputFile,
          originalBytes,
          compressedBytes: originalBytes,
          savedPercent: 0,
          width: w,
          height: h,
          mode,
        });
        return;
      }

      // Weißer Fallback-Hintergrund nur falls JPEG, bei WebP bleibt Transparenz erhalten
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);

      const outMime = 'image/webp';
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= originalBytes) {
            resolve({
              file: inputFile,
              originalBytes,
              compressedBytes: originalBytes,
              savedPercent: 0,
              width: w,
              height: h,
              mode,
            });
            return;
          }
          const baseName = inputFile.name.replace(/\.[^.]+$/, '') || 'screenshot';
          const outFile = new File([blob], `${baseName}.webp`, {
            type: outMime,
            lastModified: Date.now(),
          });
          const savedPercent = Math.max(0, Math.round((1 - outFile.size / originalBytes) * 100));
          resolve({
            file: outFile,
            originalBytes,
            compressedBytes: outFile.size,
            savedPercent,
            width: w,
            height: h,
            mode,
          });
        },
        outMime,
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({
        file: inputFile,
        originalBytes,
        compressedBytes: originalBytes,
        savedPercent: 0,
        width: 0,
        height: 0,
        mode,
      });
    };
    img.src = url;
  });
}
