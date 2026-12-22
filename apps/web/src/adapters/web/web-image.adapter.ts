import { IImageService } from '@dyad/core';
import { WebFileSystemAdapter } from './web-file-system.adapter';

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Browser HTML `<canvas>` image resize & vibrant dominant accent color extractor.
 */
export class WebImageAdapter implements IImageService {
  constructor(private readonly fs: WebFileSystemAdapter) {}

  async resizeToJpegFileAsync(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') {
      await this.fs.writeBytesAsync(destPath, inputBytes);
      return;
    }

    try {
      const copy = new Uint8Array(inputBytes.byteLength);
      copy.set(inputBytes);
      const blob = new Blob([copy.buffer]);
      const url = URL.createObjectURL(blob);
      try {
        const resizedBytes = await this.renderResizedJpegFromUrlAsync(url, maxDimension, quality);
        await this.fs.writeBytesAsync(destPath, resizedBytes);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      await this.fs.writeBytesAsync(destPath, inputBytes);
    }
  }

  async resizeFileToJpegFileAsync(
    srcPath: string,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    const bytes = await this.fs.readBytesAsync(srcPath);
    if (bytes.byteLength > 0) {
      await this.resizeToJpegFileAsync(bytes, destPath, maxDimension, quality);
    }
  }

  async extractAccentColorAsync(imagePath: string): Promise<string> {
    if (typeof document === 'undefined') return '';
    try {
      const url = this.fs.getObjectUrl(imagePath);
      const img = await this.loadImageAsync(url);
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(img, 0, 0, 32, 32);
      const data = ctx.getImageData(0, 0, 32, 32).data;

      let bestScore = -1;
      let bestR = 72;
      let bestG = 131;
      let bestB = 224;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b) / 255;
        const min = Math.min(r, g, b) / 255;
        const l = (max + min) / 2;
        const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
        if (l < 0.16 || l > 0.84 || sat < 0.2) continue;
        const score = sat * (1 - Math.abs(l - 0.5));
        if (score > bestScore) {
          bestScore = score;
          bestR = r;
          bestG = g;
          bestB = b;
        }
      }

      return bestScore > 0 ? rgbToHex(bestR, bestG, bestB) : '';
    } catch {
      return '';
    }
  }

  private async renderResizedJpegFromUrlAsync(url: string, maxDim: number, quality: number): Promise<Uint8Array> {
    const img = await this.loadImageAsync(url);
    let w = img.naturalWidth || maxDim;
    let h = img.naturalHeight || maxDim;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new Uint8Array(0);
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', Math.max(0.1, Math.min(1, quality / 100)))
    );
    if (!blob) return new Uint8Array(0);
    return new Uint8Array(await blob.arrayBuffer());
  }

  private loadImageAsync(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }
}
