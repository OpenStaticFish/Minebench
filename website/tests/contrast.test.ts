import { describe, expect, test } from 'bun:test';

type Rgb = readonly [number, number, number];

function hex(value: string): Rgb {
  const n = Number.parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blend(foreground: Rgb, background: Rgb, alpha: number): Rgb {
  return [
    Math.round(foreground[0] * alpha + background[0] * (1 - alpha)),
    Math.round(foreground[1] * alpha + background[1] * (1 - alpha)),
    Math.round(foreground[2] * alpha + background[2] * (1 - alpha)),
  ];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: Rgb, background: Rgb): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const INK_950 = hex('#061619');
const INK_900 = hex('#0a2124');
const INK_1000 = hex('#041114');
const CREAM = hex('#f7f0df');

// Token values documented in src/styles/base.css and used by the components.
const pairs: Array<{ name: string; fg: Rgb; bg: Rgb; min: number }> = [
  { name: 'heading cream on ink-950', fg: hex('#fdf8ec'), bg: INK_950, min: 7 },
  { name: 'body soft text on ink-950', fg: blend(CREAM, INK_950, 0.82), bg: INK_950, min: 7 },
  { name: 'body soft text on ink-900 cards', fg: blend(CREAM, INK_900, 0.82), bg: INK_900, min: 7 },
  { name: 'muted labels on ink-950', fg: blend(CREAM, INK_950, 0.68), bg: INK_950, min: 4.5 },
  { name: 'muted labels on ink-1000', fg: blend(CREAM, INK_1000, 0.68), bg: INK_1000, min: 4.5 },
  { name: 'amber eyebrow on ink-950', fg: hex('#ffd38f'), bg: INK_950, min: 7 },
  { name: 'mint technical tag text on ink-900', fg: hex('#9bf3dc'), bg: INK_900, min: 7 },
  { name: 'body text on cream-100', fg: hex('#10282a'), bg: hex('#f7f0df'), min: 7 },
  { name: 'soft text on cream-50 cards', fg: hex('#354e4f'), bg: hex('#fffdf7'), min: 4.5 },
  { name: 'soft text on mint feature card', fg: hex('#354e4f'), bg: hex('#d9f4ea'), min: 4.5 },
  { name: 'soft text on amber feature card', fg: hex('#354e4f'), bg: hex('#ffe6bd'), min: 4.5 },
  { name: 'soft text on sand controls section', fg: hex('#354e4f'), bg: hex('#efe2c6'), min: 4.5 },
  { name: 'soft text on mint status card', fg: hex('#354e4f'), bg: hex('#e2f6ee'), min: 4.5 },
  { name: 'muted text on cream-100', fg: hex('#4f6666'), bg: hex('#f7f0df'), min: 4.5 },
  { name: 'muted text on sand', fg: hex('#4f6666'), bg: hex('#efe2c6'), min: 4.5 },
  { name: 'teal eyebrow on cream-100', fg: hex('#0e655d'), bg: hex('#f7f0df'), min: 4.5 },
  { name: 'teal eyebrow on sand', fg: hex('#0e655d'), bg: hex('#efe2c6'), min: 4.5 },
  { name: 'primary button text on amber', fg: hex('#10211f'), bg: hex('#ffb95e'), min: 7 },
  { name: 'number badge text on amber', fg: INK_950, bg: hex('#ffb95e'), min: 7 },
  { name: 'feature number on light cards', fg: hex('#45605f'), bg: hex('#d9f4ea'), min: 4.5 },
  { name: 'checkmark on mint status card', fg: hex('#10785c'), bg: hex('#e2f6ee'), min: 4.5 },
  { name: 'numbered item on next-up card', fg: hex('#8c5218'), bg: hex('#ffe8c2'), min: 4.5 },
  { name: 'mint eyebrow mark on ink-950', fg: hex('#63e8c7'), bg: INK_950, min: 4.5 },
];

describe('colour contrast (WCAG 2.x relative luminance)', () => {
  for (const { name, fg, bg, min } of pairs) {
    test(`${name} >= ${min}:1`, () => {
      const ratio = contrast(fg, bg);
      expect(ratio).toBeGreaterThanOrEqual(min);
    });
  }
});
