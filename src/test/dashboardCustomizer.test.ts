import { describe, it, expect, beforeEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useSettingsStore, DEFAULT_DASHBOARD_WIDGETS, clampWidgetColSpan, clampWidgetRowSpan } from '../store/useSettingsStore';
import Dashboard from '../views/Dashboard';
import { ToastProvider } from '../contexts/ToastContext';

describe('Dashboard Customization System', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
    });
  });

  it('initializes with default dashboard widgets all visible', () => {
    const widgets = useSettingsStore.getState().dashboardWidgets;
    expect(widgets).toHaveLength(8);
    expect(widgets.every((w) => w.visible)).toBe(true);
    expect(widgets.some((w) => w.id === 'calendar')).toBe(true);
    expect(widgets.some((w) => w.id === 'weather')).toBe(true);
  });

  it('toggles widget visibility on and off', () => {
    useSettingsStore.getState().toggleWidgetVisibility('weather');
    let weatherWidget = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather');
    expect(weatherWidget?.visible).toBe(false);

    useSettingsStore.getState().toggleWidgetVisibility('weather');
    weatherWidget = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather');
    expect(weatherWidget?.visible).toBe(true);
  });

  it('swaps widget order when moving up or down', () => {
    const initialWidgets = [...useSettingsStore.getState().dashboardWidgets].sort((a, b) => a.order - b.order);
    const secondWidgetId = initialWidgets[1].id;

    useSettingsStore.getState().moveWidgetOrder(secondWidgetId, 'up');

    const updatedWidgets = [...useSettingsStore.getState().dashboardWidgets].sort((a, b) => a.order - b.order);
    expect(updatedWidgets[0].id).toBe(secondWidgetId);
    expect(updatedWidgets[0].order).toBe(0);
  });

  it('resets dashboard widgets to default', () => {
    useSettingsStore.getState().toggleWidgetVisibility('clock');
    useSettingsStore.getState().toggleWidgetVisibility('weather');
    useSettingsStore.getState().toggleWidgetVisibility('quote');

    expect(useSettingsStore.getState().dashboardWidgets.filter((w) => w.visible).length).toBe(5);

    useSettingsStore.getState().resetDashboardWidgets();
    expect(useSettingsStore.getState().dashboardWidgets.filter((w) => w.visible).length).toBe(8);
  });

  it('reorders widgets using drag and drop reorderWidgets', () => {
    // Initially: clock(0), weather(1), score(2), habits(3), tasks(4), activity(5), quote(6)
    useSettingsStore.getState().reorderWidgets('tasks', 'clock');

    const updatedWidgets = [...useSettingsStore.getState().dashboardWidgets].sort((a, b) => a.order - b.order);
    expect(updatedWidgets[0].id).toBe('tasks');
    expect(updatedWidgets[0].order).toBe(0);
    expect(updatedWidgets[1].id).toBe('clock');
    expect(updatedWidgets[1].order).toBe(1);

    // Verify all orders are sequential from 0 to 6
    updatedWidgets.forEach((w, idx) => {
      expect(w.order).toBe(idx);
    });
  });

  it('reorders widgets backwards correctly', () => {
    // Move clock (at top) to quote (at bottom)
    useSettingsStore.getState().reorderWidgets('clock', 'quote');

    const updatedWidgets = [...useSettingsStore.getState().dashboardWidgets].sort((a, b) => a.order - b.order);
    expect(updatedWidgets[updatedWidgets.length - 1].id).toBe('clock');
    expect(updatedWidgets[updatedWidgets.length - 1].order).toBe(7);

    // Verify sequential orders
    updatedWidgets.forEach((w, idx) => {
      expect(w.order).toBe(idx);
    });
  });

  it('handles reorderWidgets edge cases safely', () => {
    const beforeWidgets = [...useSettingsStore.getState().dashboardWidgets];
    
    // Non-existent ID
    useSettingsStore.getState().reorderWidgets('non-existent' as any, 'clock');
    expect(useSettingsStore.getState().dashboardWidgets).toEqual(beforeWidgets);

    // Same ID
    useSettingsStore.getState().reorderWidgets('clock', 'clock');
    expect(useSettingsStore.getState().dashboardWidgets).toEqual(beforeWidgets);
  });

  it('correctly reorders visible widgets when intermediate widgets are hidden', () => {
    // Hide weather (originally between clock and score)
    useSettingsStore.getState().toggleWidgetVisibility('weather');

    const visibleBefore = useSettingsStore.getState().dashboardWidgets
      .filter((w) => w.visible)
      .sort((a, b) => a.order - b.order);
    expect(visibleBefore[0].id).toBe('clock');
    expect(visibleBefore[1].id).toBe('score');

    // Simulate clicking Move Up on 'score' targeting the adjacent visible widget 'clock'
    useSettingsStore.getState().reorderWidgets('score', 'clock');

    const visibleAfter = useSettingsStore.getState().dashboardWidgets
      .filter((w) => w.visible)
      .sort((a, b) => a.order - b.order);
    expect(visibleAfter[0].id).toBe('score');
    expect(visibleAfter[1].id).toBe('clock');

    // All orders remain clean sequential integers 0..n-1
    const allWidgets = [...useSettingsStore.getState().dashboardWidgets].sort((a, b) => a.order - b.order);
    allWidgets.forEach((w, idx) => {
      expect(w.order).toBe(idx);
    });
  });

  it('preserves DEFAULT_DASHBOARD_WIDGETS immutability on reset', () => {
    const defaultCopy = JSON.parse(JSON.stringify(DEFAULT_DASHBOARD_WIDGETS));

    useSettingsStore.getState().reorderWidgets('tasks', 'clock');
    useSettingsStore.getState().resetDashboardWidgets();

    expect(DEFAULT_DASHBOARD_WIDGETS).toEqual(defaultCopy);
    expect(useSettingsStore.getState().dashboardWidgets).toEqual(defaultCopy);
  });

  it('resizes widget colSpan and rowSpan across custom 3-12 columns without forcing S/M/L/Full presets', () => {
    expect(clampWidgetColSpan(2)).toBe(3);
    expect(clampWidgetColSpan(3)).toBe(3);
    expect(clampWidgetColSpan(5)).toBe(5);
    expect(clampWidgetColSpan(7)).toBe(7);
    expect(clampWidgetColSpan(10)).toBe(10);
    expect(clampWidgetColSpan(15)).toBe(12);
    expect(clampWidgetRowSpan(0)).toBe(1);
    expect(clampWidgetRowSpan(5)).toBe(2);

    useSettingsStore.getState().resizeWidget('weather', 5, 1);
    const customWeather = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather');
    expect(customWeather?.colSpan).toBe(5);
    expect(customWeather?.rowSpan).toBe(1);

    useSettingsStore.getState().resizeWidget('tasks', 12, 2);
    const updated = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'tasks');
    expect(updated?.colSpan).toBe(12);
    expect(updated?.rowSpan).toBe(2);

    useSettingsStore.getState().resetDashboardWidgets();
    const afterReset = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'tasks');
    expect(afterReset?.colSpan).toBe(8);
    expect(afterReset?.rowSpan).toBe(1);
  });

  it('persists custom dragged spans through storage merge and supports saving/restoring a custom preset', () => {
    const persistOptions = (useSettingsStore as unknown as { persist: { getOptions: () => { merge: (p: any, c: any) => any } } }).persist.getOptions();
    const merged = persistOptions.merge(
      {
        dashboardWidgets: [
          { id: 'weather', label: 'Weather Information', visible: true, order: 0, colSpan: 5, rowSpan: 1 },
          { id: 'tasks', label: 'Prioritized Tasks', visible: true, order: 1 },
          { id: 'habits', label: 'Quick Habit Tracker', visible: true, order: 2 },
        ],
      },
      useSettingsStore.getState()
    );

    const weatherW = merged.dashboardWidgets.find((w: any) => w.id === 'weather');
    const tasksW = merged.dashboardWidgets.find((w: any) => w.id === 'tasks');
    const habitsW = merged.dashboardWidgets.find((w: any) => w.id === 'habits');
    expect(weatherW.colSpan).toBe(5);
    expect(tasksW.colSpan).toBe(8);
    expect(tasksW.rowSpan).toBe(1);
    expect(habitsW.colSpan).toBe(4);
    expect(habitsW.rowSpan).toBe(1);

    // Save current layout as a custom preset, reset to default, and restore custom preset
    useSettingsStore.getState().resizeWidget('weather', 5, 1);
    useSettingsStore.getState().reorderWidgets('weather', 'score');
    useSettingsStore.getState().saveCustomDashboardPreset();

    useSettingsStore.getState().resetDashboardWidgets();
    expect(useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather')?.colSpan).toBe(8);

    useSettingsStore.getState().applyCustomDashboardPreset();
    const restoredWeather = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather');
    expect(restoredWeather?.colSpan).toBe(5);
    expect(useSettingsStore.getState().savedCustomDashboardWidgets).not.toBeNull();
  });

  it('allows customizing Calendar and Weather separately (visibility, order, and span)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    useSettingsStore.getState().resizeWidget('calendar', 4, 1);
    useSettingsStore.getState().resizeWidget('weather', 6, 1);
    useSettingsStore.getState().toggleWidgetVisibility('calendar');
    window.innerWidth = 1280;

    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);

    try {
      await act(async () => {
        root.render(
          React.createElement(ToastProvider, null, React.createElement(Dashboard))
        );
      });

      expect(div.querySelector('[data-testid="dashboard-calendar-card"]')).toBeNull();
      expect(div.querySelector('[data-testid="dashboard-weather-card"]')).not.toBeNull();

      await act(async () => {
        useSettingsStore.getState().toggleWidgetVisibility('calendar');
      });

      expect(div.querySelector('[data-testid="dashboard-calendar-card"]')).not.toBeNull();
      const calSpan = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'calendar')?.colSpan;
      const weatherSpan = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'weather')?.colSpan;
      expect(calSpan).toBe(4);
      expect(weatherSpan).toBe(6);
    } finally {
      act(() => root.unmount());
      div.remove();
      vi.unstubAllGlobals();
    }
  });

  it('keeps saved desktop colSpan/rowSpan untouched when Dashboard renders in mobile viewport', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    useSettingsStore.getState().resizeWidget('score', 12, 2);
    window.innerWidth = 390;

    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);

    try {
      await act(async () => {
        root.render(
          React.createElement(ToastProvider, null, React.createElement(Dashboard))
        );
      });

      const scoreWidget = useSettingsStore.getState().dashboardWidgets.find((w) => w.id === 'score');
      expect(scoreWidget?.colSpan).toBe(12);
      expect(scoreWidget?.rowSpan).toBe(2);
    } finally {
      act(() => root.unmount());
      div.remove();
      vi.unstubAllGlobals();
      window.innerWidth = 1280;
    }
  });
});
