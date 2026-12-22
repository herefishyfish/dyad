import { Injectable, Type, computed, signal } from '@angular/core';

export interface DpModalAction<TResult = unknown> {
  label: string;
  variant?: 'accent' | 'transparent' | 'danger';
  result?: TResult;
}

export interface DpModalConfig<TData = unknown, TResult = unknown> {
  title?: string;
  message?: string;
  component?: Type<unknown>;
  componentInputs?: Record<string, unknown>;
  data?: TData;
  width?: number;
  maxWidth?: number;
  showCloseButton?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  actions?: readonly DpModalAction<TResult>[];
}

export interface DpModalEntry<TData = unknown, TResult = unknown> {
  readonly id: string;
  readonly config: Required<Pick<DpModalConfig<TData, TResult>, 'showCloseButton' | 'closeOnBackdropClick' | 'closeOnEscape' | 'width'>> &
    DpModalConfig<TData, TResult>;
  readonly resolve: (result: TResult | undefined) => void;
}

export interface DpModalRef<TResult = unknown> {
  readonly id: string;
  readonly afterClosed: Promise<TResult | undefined>;
  close(result?: TResult): void;
}

@Injectable({ providedIn: 'root' })
export class DpModalService {
  private nextId = 1;
  private readonly stackSignal = signal<readonly DpModalEntry<any, any>[]>([]);

  readonly modals = this.stackSignal.asReadonly();
  readonly activeModal = computed<DpModalEntry<any, any> | null>(() => {
    const stack = this.stackSignal();
    return stack.length > 0 ? stack[stack.length - 1] : null;
  });
  readonly hasOpenModal = computed<boolean>(() => this.stackSignal().length > 0);

  open<TResult = unknown, TData = unknown>(config: DpModalConfig<TData, TResult>): DpModalRef<TResult> {
    const id = `dp-modal-${this.nextId++}`;
    let resolveFn!: (result: TResult | undefined) => void;
    const afterClosed = new Promise<TResult | undefined>((resolve) => {
      resolveFn = resolve;
    });

    const entry: DpModalEntry<TData, TResult> = {
      id,
      config: {
        ...config,
        width: config.width ?? 460,
        showCloseButton: config.showCloseButton ?? true,
        closeOnBackdropClick: config.closeOnBackdropClick ?? true,
        closeOnEscape: config.closeOnEscape ?? true,
      },
      resolve: resolveFn,
    };

    this.stackSignal.update((stack) => [...stack, entry]);

    return {
      id,
      afterClosed,
      close: (result?: TResult) => this.close(id, result),
    };
  }

  confirm(options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    width?: number;
  }): Promise<boolean> {
    const ref = this.open<boolean>({
      title: options.title,
      message: options.message,
      width: options.width ?? 420,
      actions: [
        { label: options.cancelLabel ?? 'Cancel', variant: 'transparent', result: false },
        { label: options.confirmLabel ?? 'OK', variant: 'accent', result: true },
      ],
    });
    return ref.afterClosed.then((res) => res === true);
  }

  alert(options: { title: string; message: string; okLabel?: string; width?: number }): Promise<void> {
    const ref = this.open<void>({
      title: options.title,
      message: options.message,
      width: options.width ?? 420,
      actions: [{ label: options.okLabel ?? 'OK', variant: 'accent', result: undefined }],
    });
    return ref.afterClosed.then(() => undefined);
  }

  close<TResult = unknown>(id: string, result?: TResult): void {
    const stack = this.stackSignal();
    const target = stack.find((m) => m.id === id);
    if (!target) {
      return;
    }
    this.stackSignal.set(stack.filter((m) => m.id !== id));
    target.resolve(result);
  }

  closeTop<TResult = unknown>(result?: TResult): boolean {
    const top = this.activeModal();
    if (!top) {
      return false;
    }
    this.close(top.id, result);
    return true;
  }

  closeAll(): void {
    const existing = this.stackSignal();
    this.stackSignal.set([]);
    for (const entry of existing) {
      entry.resolve(undefined);
    }
  }

  /**
   * Handles Escape key (called from global keyboard listener or `DyadDesktopShell.KeyShortcut`).
   * Returns `true` if a modal was dismissed.
   */
  handleEscapeKey(): boolean {
    const top = this.activeModal();
    if (!top || !top.config.closeOnEscape) {
      return false;
    }
    this.close(top.id, undefined);
    return true;
  }
}
