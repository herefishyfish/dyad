import { ILogger } from '@dyad/core';
import { getDyadNative, NativeLogger } from './native-bridge.types';

function formatCaller(callerClass?: string, callerMethod?: string): string {
  if (callerClass && callerMethod) {
    return `${callerClass}.${callerMethod}`;
  }
  return callerClass || callerMethod || '';
}

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.stack || error.message;
  }
  if (error === undefined || error === null) {
    return '';
  }
  return String(error);
}

export class WindowsLoggerAdapter implements ILogger {
  private readonly loggerOverride?: NativeLogger;

  constructor(logger?: NativeLogger) {
    this.loggerOverride = logger;
  }

  private get native(): NativeLogger | undefined {
    return this.loggerOverride ?? getDyadNative()?.DyadLogger;
  }

  info(message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const native = this.native;
    if (native) {
      native.Info(message, caller);
    } else {
      console.log(caller ? `[INFO] [${caller}] ${message}` : `[INFO] ${message}`);
    }
  }

  warn(message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const native = this.native;
    if (native) {
      native.Warn(message, caller);
    } else {
      console.warn(caller ? `[WARN] [${caller}] ${message}` : `[WARN] ${message}`);
    }
  }

  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    const caller = formatCaller(callerClass, callerMethod);
    const detail = formatErrorDetail(error);
    const combined = detail ? `${message} | ${detail}` : message;
    const native = this.native;
    if (native) {
      native.Error(combined, caller);
    } else {
      console.error(caller ? `[ERROR] [${caller}] ${combined}` : `[ERROR] ${combined}`);
    }
  }

  getLogFilePath(): string {
    return this.native?.GetLogFilePath() ?? '';
  }
}
