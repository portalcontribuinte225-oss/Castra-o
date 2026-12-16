// A label may be skipped on a narrow axis, but its column, tooltip and table row always remain.
export function fitColumnLabels(width: number, labels: string[], valueChars: number) {
  const count = Math.max(1, labels.length);
  const charLimit = width < 520 ? 15 : 26;
  const longest = Math.min(charLimit, Math.max(0, ...labels.map((label) => label.length)));
  const textWidth = longest * 7;
  const tilted = (width - 16) / count < textWidth + 16;
  // Rotating names by 60 degrees projects half the text width to the left of each tick.
  // When values move to the Y axis, its gutter already covers much of that space.
  const gutter = tilted ? Math.ceil(textWidth / 2) + 6 : 8;
  const showValues = (width - gutter - 8) / count >= Math.max(16, valueChars * 8 + 6);
  const valueAxis = showValues ? 0 : 44;
  const left = Math.max(0, gutter - valueAxis);
  const slot = Math.max(1, (width - left - valueAxis - 8) / count);
  return {
    showValues, left, charLimit,
    angle: tilted ? -60 : 0,
    axisHeight: tilted ? Math.ceil(textWidth * 0.87) + 24 : 30,
    interval: tilted ? Math.max(0, Math.ceil(18 / slot) - 1) : 0,
  };
}
