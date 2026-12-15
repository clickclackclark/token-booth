import type { Preferences, WidgetMode } from './skin-api';

/** The card sizes from the design, plus a margin for its shadow and the control bar under it. */
export const CARD_SIZES: Record<WidgetMode, { width: number; height: number }> = {
  compact: { width: 400, height: 296 },
  expanded: { width: 640, height: 420 },
};
export const CARD_MARGIN = 12;
export const CONTROL_BAR_HEIGHT = 56;

export const WINDOW_SIZES: Record<WidgetMode, { width: number; height: number }> = {
  compact: {
    width: CARD_SIZES.compact.width + CARD_MARGIN * 2,
    height: CARD_SIZES.compact.height + CARD_MARGIN * 2 + CONTROL_BAR_HEIGHT,
  },
  expanded: {
    width: CARD_SIZES.expanded.width + CARD_MARGIN * 2,
    height: CARD_SIZES.expanded.height + CARD_MARGIN * 2 + CONTROL_BAR_HEIGHT,
  },
};

/** The window's size for a card `cardHeight` px tall (the mode's card height when omitted). */
export function windowSize(mode: WidgetMode, cardHeight?: number): { width: number; height: number } {
  const height = Math.ceil(cardHeight ?? CARD_SIZES[mode].height);
  return { width: WINDOW_SIZES[mode].width, height: height + CARD_MARGIN * 2 + CONTROL_BAR_HEIGHT };
}

export type ShellView = 'summary' | 'details' | 'settings';

/** What the main process tells the widget page. */
export interface WidgetState {
  skinId: string;
  mode: WidgetMode;
  alwaysOnTop: boolean;
  /** Whether macOS opens the app at login; null when running from source, where it can't be set. */
  launchAtLogin: boolean | null;
  preferences: Preferences;
  forcedView?: { view: ShellView; agentId?: string };
}
