// Proctoring records presence and focus on the exam tab — nothing more.
// A browser cannot see a second monitor, a phone, or another person, and the
// product must never imply otherwise (build plan §2.2.4).

export type ProctorEventType =
  | 'fullscreen_enter' | 'fullscreen_exit' | 'tab_blur' | 'tab_focus'
  | 'visibility_hidden' | 'visibility_visible' | 'copy_attempt' | 'paste_attempt'
  | 'context_menu' | 'devtools_suspected' | 'resize_suspicious'
  | 'heartbeat_missed' | 'heartbeat_resumed' | 'network_lost' | 'network_restored'
  | 'warning_issued' | 'forced_submit' | 'unsupported_environment';

export interface ProctorEvent {
  type: ProctorEventType;
  occurredAt: string;
  durationMs?: number;
  details?: Record<string, unknown>;
}

export interface ProctoringCapabilities {
  fullscreen: boolean;
  visibility: boolean;
  clipboard: boolean;
}

/** Implemented per platform: web in apps/web, React Native in Phase 6. */
export interface ProctoringAdapter {
  capabilities(): ProctoringCapabilities;
  start(onEvent: (e: ProctorEvent) => void): void;
  stop(): void;
  requestFullscreen(): Promise<boolean>;
  isFullscreen(): boolean;
}

export interface ProctoringProfile {
  require_fullscreen: boolean;
  block_copy_paste: boolean;
  block_context_menu: boolean;
  max_tab_switches: number | null;
  heartbeat_interval_sec: number;
}

export const DEFAULT_PROFILE: ProctoringProfile = {
  require_fullscreen: false,
  block_copy_paste: false,
  block_context_menu: false,
  max_tab_switches: null,
  heartbeat_interval_sec: 15,
};

/** Severity the server should file an event under. */
export function severityOf(t: ProctorEventType): 'info' | 'warning' | 'critical' {
  switch (t) {
    case 'tab_blur':
    case 'visibility_hidden':
    case 'fullscreen_exit':
    case 'paste_attempt':
    case 'devtools_suspected':
    case 'heartbeat_missed':
      return 'warning';
    case 'forced_submit':
      return 'critical';
    default:
      return 'info';
  }
}

/** Honest, non-accusatory description for teachers. */
export function describeFocus(r: { tab_switches: number; fullscreen_exits: number; total_blur_ms: number }): string {
  const parts: string[] = [];
  if (r.tab_switches) parts.push(`Left the exam tab ${r.tab_switches} time${r.tab_switches === 1 ? '' : 's'}`);
  if (r.fullscreen_exits) parts.push(`exited full screen ${r.fullscreen_exits} time${r.fullscreen_exits === 1 ? '' : 's'}`);
  if (r.total_blur_ms >= 1000) parts.push(`away for ${Math.round(r.total_blur_ms / 1000)} s in total`);
  return parts.length ? parts.join(', ') + '.' : 'Stayed on the exam tab throughout.';
}
