import { IImageService } from '@dyad/core';
import { getDyadNative, NativeImageBridge } from './native-bridge.types';

export class WindowsImageAdapter implements IImageService {
  private readonly bridgeOverride?: NativeImageBridge;

  constructor(bridge?: NativeImageBridge) {
    this.bridgeOverride = bridge;
  }

  private get bridge(): NativeImageBridge {
    const b = this.bridgeOverride ?? getDyadNative()?.DyadImageBridge;
    if (!b) {
      throw new Error('DyadImageBridge is not available in the current runtime.');
    }
    return b;
  }

  async resizeToJpegFileAsync(
    inputBytes: Uint8Array,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    await this.bridge.ResizeBytesToJpegFileAsync(inputBytes, destPath, maxDimension, quality);
  }

  async resizeFileToJpegFileAsync(
    srcPath: string,
    destPath: string,
    maxDimension: number,
    quality: number
  ): Promise<void> {
    await this.bridge.ResizeFileToJpegFileAsync(srcPath, destPath, maxDimension, quality);
  }

  async extractAccentColorAsync(imagePath: string): Promise<string> {
    return (await this.bridge.ExtractAccentColorAsync(imagePath)) || '';
  }
}
