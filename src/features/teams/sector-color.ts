import { readSectorColor } from "../../../shared/sector-color-contract.js";

// The gray of a sector with no color of its own and of the triage queue.
export const NEUTRAL_SECTOR_COLOR = "#64748B";
// How much of the sector color the soft background keeps; the rest is white.
const SOFT_BACKGROUND_SHARE = 0.14;
// The least contrast of normal text on its background (WCAG AA).
export const MIN_TEXT_CONTRAST = 4.5;
const DARKENING_STEP = 0.05;

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as Rgb;
}

function toHex(rgb: Rgb) {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

// `share` of the target color, the rest of the base color.
function mix(base: Rgb, target: Rgb, share: number): Rgb {
  return base.map((channel, index) => channel + (target[index] - channel) * share) as Rgb;
}

function luminance(rgb: Rgb) {
  const [red, green, blue] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first: string, second: string) {
  const [lighter, darker] = [luminance(toRgb(first)), luminance(toRgb(second))].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface SectorColorTokens {
  accent: string;
  soft: string;
  text: string;
}

// The colors of a sector strip: its own color as the accent, a soft background made from it and a text dark enough to read on
// that background. A missing or invalid color falls back to the neutral gray.
export function sectorColorTokens(color?: string | null): SectorColorTokens {
  const accent = readSectorColor(color).color || NEUTRAL_SECTOR_COLOR;
  const base = toRgb(accent);
  const soft = toHex(mix(base, WHITE, 1 - SOFT_BACKGROUND_SHARE));
  let darkening = 0;
  let text = toHex(base);
  while (contrastRatio(text, soft) < MIN_TEXT_CONTRAST && darkening < 1) {
    darkening = Math.min(1, darkening + DARKENING_STEP);
    text = toHex(mix(base, BLACK, darkening));
  }
  return { accent, soft, text };
}
