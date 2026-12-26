/** Tabs of the interview room's side panel, in order. */
export const PANEL_TABS = [
  'transcript',
  'notes',
  'cheatSheet',
  'analysis',
] as const;

export type PanelTab = (typeof PANEL_TABS)[number];
