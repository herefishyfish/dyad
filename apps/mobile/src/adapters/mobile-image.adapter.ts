import { ImageSource } from '@nativescript/core';
import { IImageService } from '@dyad/core';
import {
  AndroidDyadCoreJni,
  getAndroidRustJni,
  readLastJniError,
  toJavaByteArray,
} from './mobile-rust-jni';

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Mobile image resizing & vibrant accent color adapter:
 * - Android (primary): Shared Rust `image` crate via JNI (Lanczos3 resize + atomic JPEG write +
 *   384-bucket vibrant HSL dominant accent extraction).
 * - Fallback: `@nativescript/core` `ImageSource`.
 */
export class MobileImageAdapter implements IImageService {
  private readonly jniOverride?: AndroidDyadCoreJni;

  constructor(jni?: AndroidDyadCoreJni) {
    this.jniOverride = jni;
  }

  private get rustJni(): AndroidDyadCoreJni | null {
    return getAndroidRustJni(this.jniOverride);
  }

  async resizeToJpegFileAsync(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    const jni = this.rustJni;
    if (jni) {
      const rc = jni.nativeImageResizeBytesToJpegFile(
        toJavaByteArray(inputBytes),
        destPath,
        maxDimension,
        quality
      );
      if (rc !== 0) {
        throw new Error(readLastJniError(jni, `Failed to resize image bytes to ${destPath}`));
      }
      return;
    }

    const source = await ImageSource.fromData(inputBytes);
    if (!source) {
      throw new Error('Could not decode image bytes');
    }
    const resized =
      source.width > maxDimension || source.height > maxDimension
        ? source.resize(maxDimension, true)
        : source;
    const ok = resized.saveToFile(destPath, 'jpeg', Math.max(10, Math.min(100, quality)));
    if (!ok) {
      throw new Error(`Failed to save resized JPEG to ${destPath}`);
    }
  }

  async resizeFileToJpegFileAsync(
    srcPath: string,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    const jni = this.rustJni;
    if (jni) {
      const rc = jni.nativeImageResizeFileToJpegFile(srcPath, destPath, maxDimension, quality);
      if (rc !== 0) {
        throw new Error(readLastJniError(jni, `Failed to resize image file ${srcPath} to ${destPath}`));
      }
      return;
    }

    const source = await ImageSource.fromFile(srcPath);
    if (!source) {
      throw new Error(`Could not decode image file ${srcPath}`);
    }
    const resized =
      source.width > maxDimension || source.height > maxDimension
        ? source.resize(maxDimension, true)
        : source;
    const ok = resized.saveToFile(destPath, 'jpeg', Math.max(10, Math.min(100, quality)));
    if (!ok) {
      throw new Error(`Failed to save resized JPEG to ${destPath}`);
    }
  }

  async extractAccentColorAsync(imagePath: string): Promise<string> {
    const jni = this.rustJni;
    if (jni) {
      const hex = jni.nativeImageExtractAccentColor(imagePath);
      return hex ? String(hex) : '';
    }

    try {
      const source = await ImageSource.fromFile(imagePath);
      if (!source) return '';

      if (typeof __ANDROID__ !== 'undefined' && __ANDROID__ && source.android) {
        const scaled = source.resize(32, false);
        const bmp = scaled.android;
        const w: number = bmp.getWidth();
        const h: number = bmp.getHeight();
        let bestScore = -1;
        let bestR = 251;
        let bestG = 31;
        let bestB = 96;

        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            const px: number = bmp.getPixel(x, y);
            const r = (px >> 16) & 0xff;
            const g = (px >> 8) & 0xff;
            const b = px & 0xff;
            const max = Math.max(r, g, b) / 255;
            const min = Math.min(r, g, b) / 255;
            const l = (max + min) / 2;
            const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
            if (l < 0.18 || l > 0.82 || sat < 0.22) continue;
            const score = sat * (1 - Math.abs(l - 0.5));
            if (score > bestScore) {
              bestScore = score;
              bestR = r;
              bestG = g;
              bestB = b;
            }
          }
        }
        return bestScore > 0 ? rgbToHex(bestR, bestG, bestB) : '';
      }
    } catch {
      // Ignore extraction failure
    }
    return '';
  }

  async extractAccentColorBytesAsync(inputBytes: Uint8Array): Promise<string> {
    const jni = this.rustJni;
    if (jni) {
      const hex = jni.nativeImageExtractAccentColorBytes(toJavaByteArray(inputBytes));
      return hex ? String(hex) : '';
    }
    return '';
  }
}
