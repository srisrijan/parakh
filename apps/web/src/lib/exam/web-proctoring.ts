'use client';
import type { ProctorEvent, ProctoringAdapter, ProctoringCapabilities, ProctoringProfile } from '@parakh/core';

/** Browser implementation of the core ProctoringAdapter. Records presence and focus only. */
export class WebProctoringAdapter implements ProctoringAdapter {
  private off: (() => void)[] = [];
  private hiddenAt: number | null = null;
  constructor(private profile: ProctoringProfile) {}

  capabilities(): ProctoringCapabilities {
    return {
      fullscreen: typeof document !== 'undefined' && !!document.documentElement.requestFullscreen,
      visibility: typeof document !== 'undefined' && 'visibilityState' in document,
      clipboard: true,
    };
  }

  isFullscreen() {
    return !!document.fullscreenElement;
  }

  async requestFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      return true;
    } catch {
      return false;
    }
  }

  start(emit: (e: ProctorEvent) => void) {
    const now = () => new Date().toISOString();
    const on = <K extends keyof DocumentEventMap>(t: K, fn: (e: DocumentEventMap[K]) => void, target: Document | Window = document) => {
      target.addEventListener(t, fn as EventListener);
      this.off.push(() => target.removeEventListener(t, fn as EventListener));
    };
    on('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
        emit({ type: 'visibility_hidden', occurredAt: now() });
      } else {
        const ms = this.hiddenAt ? Date.now() - this.hiddenAt : undefined;
        this.hiddenAt = null;
        emit({ type: 'visibility_visible', occurredAt: now(), durationMs: ms });
      }
    });
    on('fullscreenchange', () => emit({ type: document.fullscreenElement ? 'fullscreen_enter' : 'fullscreen_exit', occurredAt: now() }));
    on('copy', (e) => { emit({ type: 'copy_attempt', occurredAt: now() }); if (this.profile.block_copy_paste) e.preventDefault(); });
    on('cut', (e) => { emit({ type: 'copy_attempt', occurredAt: now(), details: { cut: true } }); if (this.profile.block_copy_paste) e.preventDefault(); });
    on('paste', (e) => { emit({ type: 'paste_attempt', occurredAt: now() }); if (this.profile.block_copy_paste) e.preventDefault(); });
    on('contextmenu', (e) => { emit({ type: 'context_menu', occurredAt: now() }); if (this.profile.block_context_menu) e.preventDefault(); });
    const onOffline = () => emit({ type: 'network_lost', occurredAt: now() });
    const onOnline = () => emit({ type: 'network_restored', occurredAt: now() });
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    this.off.push(() => { window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline); });
  }

  stop() {
    this.off.forEach((f) => f());
    this.off = [];
  }
}
