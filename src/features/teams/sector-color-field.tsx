import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { configFieldStyle } from "../../components/ui";
import { NEUTRAL_SECTOR_COLOR } from "./sector-color";

interface SectorColorFieldProps {
  value: string;
  onChange: (value: string) => void;
}

const swatchStyle = [
  "tw:h-11 tw:w-11 tw:shrink-0 tw:cursor-pointer tw:rounded-[var(--ui-radius-md)] tw:border tw:border-solid tw:border-card-border tw:bg-card-surface tw:p-1",
  "tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent",
  "tw:[&::-webkit-color-swatch-wrapper]:p-0 tw:[&::-webkit-color-swatch]:rounded-[6px] tw:[&::-webkit-color-swatch]:border-0 tw:[&::-moz-color-swatch]:rounded-[6px] tw:[&::-moz-color-swatch]:border-0",
].join(" ");

export function SectorColorField({ value, onChange }: SectorColorFieldProps) {
  const { color } = readSectorColor(value);
  return (
    <label className={configFieldStyle}>
      <span>Cor</span>
      <input type="color" className={swatchStyle} value={(color || NEUTRAL_SECTOR_COLOR).toLowerCase()}
        onChange={(event) => onChange(event.target.value.toUpperCase())} />
    </label>
  );
}
