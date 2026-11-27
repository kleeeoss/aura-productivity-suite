import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  THEME_WORLDS,
  THEME_MODE_TOKENS,
  getThemeSurfaceTokens,
  computeAccessibleTextOnColor,
  type ThemeWorldId,
} from '../utils/multiverseTheme';

interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColor(color: string, fallbackBg: RGBA = { r: 12, g: 13, b: 16, a: 1 }): RGBA {
  const c = color.trim().toLowerCase();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
  }
  const rgbaMatch = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (rgbaMatch) {
    const fg: RGBA = {
      r: Number(rgbaMatch[1]),
      g: Number(rgbaMatch[2]),
      b: Number(rgbaMatch[3]),
      a: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
    if (fg.a < 1) {
      return {
        r: fg.r * fg.a + fallbackBg.r * (1 - fg.a),
        g: fg.g * fg.a + fallbackBg.g * (1 - fg.a),
        b: fg.b * fg.a + fallbackBg.b * (1 - fg.a),
        a: 1,
      };
    }
    return fg;
  }
  throw new Error(`Unsupported color format in contrast test: ${color}`);
}

function relativeLuminance(rgb: RGBA): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

function contrastRatio(fgColor: string, bgColor: string): number {
  const bg = parseColor(bgColor);
  const fg = parseColor(fgColor, bg);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Multiverse 16-Combo WCAG Contrast & Token Parity Guard', () => {
  const worldIds = Object.keys(THEME_WORLDS) as ThemeWorldId[];
  const modes = ['light', 'dark'] as const;

  it('covers all 8 Multiverse worlds in both light and dark modes (16 combos)', () => {
    expect(worldIds).toHaveLength(8);
    for (const id of worldIds) {
      for (const mode of modes) {
        expect(THEME_MODE_TOKENS[id]?.[mode]).toBeDefined();
        const tokens = getThemeSurfaceTokens(id, mode);
        expect(tokens.surface0).toBeTruthy();
        expect(tokens.surface1).toBeTruthy();
        expect(tokens.surface2).toBeTruthy();
        expect(tokens.sidebarBg).toBeTruthy();
        expect(tokens.titlebarBg).toBeTruthy();
        expect(tokens.inputBg).toBeTruthy();
        expect(tokens.textOnAccent).toBeTruthy();
      }
    }
  });

  for (const worldId of Object.keys(THEME_WORLDS) as ThemeWorldId[]) {
    for (const mode of ['light', 'dark'] as const) {
      it(`[${worldId} × ${mode}] meets WCAG AA contrast across all surfaces, inputs, borders, and accents`, () => {
        const t = getThemeSurfaceTokens(worldId, mode);

        const primarySurfaces: Array<[string, string]> = [
          ['surface0', t.surface0],
          ['surface1', t.surface1],
          ['surface2', t.surface2],
          ['surface3', t.surface3],
          ['sidebarBg', t.sidebarBg],
          ['titlebarBg', t.titlebarBg],
          ['inputBg', t.inputBg],
        ];

        for (const [surfaceName, bg] of primarySurfaces) {
          const primaryRatio = contrastRatio(t.textPrimary, bg);
          expect(
            primaryRatio,
            `${worldId}/${mode} textPrimary (${t.textPrimary}) on ${surfaceName} (${bg}) was ${primaryRatio.toFixed(2)}`
          ).toBeGreaterThanOrEqual(4.5);
        }

        const secondaryOnCard = contrastRatio(t.textSecondary, t.surface1);
        expect(
          secondaryOnCard,
          `${worldId}/${mode} textSecondary on surface1 was ${secondaryOnCard.toFixed(2)}`
        ).toBeGreaterThanOrEqual(4.5);

        const mutedOnCard = contrastRatio(t.textMuted, t.surface1);
        expect(
          mutedOnCard,
          `${worldId}/${mode} textMuted on surface1 was ${mutedOnCard.toFixed(2)}`
        ).toBeGreaterThanOrEqual(3.0);

        const borderOnInput = contrastRatio(t.borderColor, t.inputBg);
        expect(
          borderOnInput,
          `${worldId}/${mode} borderColor (${t.borderColor}) on inputBg (${t.inputBg}) was ${borderOnInput.toFixed(2)}`
        ).toBeGreaterThanOrEqual(3.0);

        const borderOnSurface1 = contrastRatio(t.borderColor, t.surface1);
        expect(
          borderOnSurface1,
          `${worldId}/${mode} borderColor (${t.borderColor}) on surface1 (${t.surface1}) was ${borderOnSurface1.toFixed(2)}`
        ).toBeGreaterThanOrEqual(3.0);

        const onAccentRatio = contrastRatio(t.textOnAccent, t.accentPrimary);
        expect(
          onAccentRatio,
          `${worldId}/${mode} textOnAccent (${t.textOnAccent}) on accentPrimary (${t.accentPrimary}) was ${onAccentRatio.toFixed(2)}`
        ).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('defines explicit [data-theme][data-mode] token blocks in src/themes.css for all 16 combinations', () => {
    const cssPath = path.resolve(__dirname, '../themes.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    for (const id of worldIds) {
      for (const mode of modes) {
        const selector = `[data-theme='${id}'][data-mode='${mode}']`;
        expect(css, `Missing CSS block for ${selector}`).toContain(selector);
      }
    }

    // Legacy IDs stay mapped for backwards compatibility
    expect(css).toContain("[data-theme='glass'][data-mode='light']");
    expect(css).toContain("[data-theme='sunset'][data-mode='dark']");
    expect(css).toContain("[data-theme='midnight'][data-mode='light']");
    expect(css).toContain("[data-theme='forest'][data-mode='light']");
  });

  it('computes accessible text-on-accent for arbitrary custom accent colors', () => {
    expect(computeAccessibleTextOnColor('#facc15')).toBe('#0f172a');
    expect(computeAccessibleTextOnColor('#4f46e5')).toBe('#ffffff');
    expect(computeAccessibleTextOnColor('#22c55e')).toBe('#0f172a');
  });
});
