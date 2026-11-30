import { sectorColorTokens } from "./sector-color";

interface SectorStripProps {
  name: string;
  color?: string | null;
  className?: string;
}

const stripStyle = [
  "tw:flex tw:w-[22px] tw:shrink-0 tw:items-center tw:justify-center tw:overflow-hidden tw:py-2",
  "tw:border-0 tw:border-l-[3px] tw:border-solid",
].join(" ");
const nameStyle = [
  "tw:max-h-full tw:truncate tw:rotate-180 tw:[writing-mode:vertical-rl]",
  "tw:text-[length:var(--type-size-detail)] tw:font-medium tw:leading-none",
].join(" ");

// The vertical strip on the left edge of an attendance card: the sector name, always visible, on a soft background of its color.
export function SectorStrip({ name, color, className = "" }: SectorStripProps) {
  const { accent, soft, text } = sectorColorTokens(color);
  return (
    <span className={`${stripStyle} ${className}`.trim()} style={{ borderLeftColor: accent, backgroundColor: soft, color: text }} title={name}>
      <span className={nameStyle}>{name}</span>
    </span>
  );
}
