import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_PREFERENCES,
  sanitizeAppPreferences,
  useAppPreferencesStore,
} from './appPreferencesStore';

describe('appPreferencesStore', () => {
  it('sanitizes invalid or out-of-range preference values safely', () => {
    const clean = sanitizeAppPreferences({
      startPage: 'invalid',
      accentPreset: 'neon-unknown',
      uiScale: 99,
      canvasFontSize: 4,
      wheelZoomSpeed: -2,
      gridSnapStep: 33,
      agentHistoryTurns: 999,
      crispTextRendering: false,
    });

    expect(clean.startPage).toBe('canvas');
    expect(clean.accentPreset).toBe('indigo');
    expect(clean.uiScale).toBe(1.12);
    expect(clean.canvasFontSize).toBe(12);
    expect(clean.wheelZoomSpeed).toBe(0.5);
    expect(clean.gridSnapStep).toBe(20);
    expect(clean.agentHistoryTurns).toBe(8);
    expect(clean.crispTextRendering).toBe(false);
    expect(clean.defaultToolMode).toBe('pan');
  });

  it('migrates legacy v1 preferences to default left-drag pan while respecting v2 explicit choice', () => {
    const legacy = sanitizeAppPreferences({ defaultToolMode: 'select' });
    expect(legacy.defaultToolMode).toBe('pan');
    expect(legacy.prefsVersion).toBe(2);

    const v2Select = sanitizeAppPreferences({ prefsVersion: 2, defaultToolMode: 'select' });
    expect(v2Select.defaultToolMode).toBe('select');
  });

  it('updates and resets preferences cleanly', () => {
    const store = useAppPreferencesStore.getState();
    store.setPref('canvasFontSize', 17);
    store.setPref('accentPreset', 'emerald');
    expect(useAppPreferencesStore.getState().prefs.canvasFontSize).toBe(17);
    expect(useAppPreferencesStore.getState().prefs.accentPreset).toBe('emerald');

    store.resetPrefs();
    expect(useAppPreferencesStore.getState().prefs).toEqual(DEFAULT_APP_PREFERENCES);
  });
});
