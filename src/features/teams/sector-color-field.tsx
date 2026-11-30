import { useId } from "react";
import { RotateCcw } from "lucide-react";
import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { configFieldStyle } from "../../components/ui";
import { NEUTRAL_SECTOR_COLOR } from "./sector-color";
import { SectorStrip } from "./sector-strip";

interface SectorColorFieldProps {
  // What the HEX box holds; empty means the neutral default.
  value: string;
  sectorName: string;
  onChange: (value: string) => void;
}

const swatchStyle = [
  "tw:h-11 tw:w-11 tw:shrink-0 tw:cursor-pointer tw:rounded-[var(--ui-radius-md)] tw:border tw:border-solid tw:border-card-border tw:bg-card-surface tw:p-1",
  "tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent",
  "tw:[&::-webkit-color-swatch-wrapper]:p-0 tw:[&::-webkit-color-swatch]:rounded-[6px] tw:[&::-webkit-color-swatch]:border-0 tw:[&::-moz-color-swatch]:rounded-[6px] tw:[&::-moz-color-swatch]:border-0",
].join(" ");

// The identification color of a sector, next to its name: a clickable swatch, the HEX code kept in step with it, the way back to
// the neutral default and a preview of the strip the attendance cards show.
export function SectorColorField({ value, sectorName, onChange }: SectorColorFieldProps) {
  const id = useId();
  const { valid, color } = readSectorColor(value);
  const errorId = `${id}-error`;
  return (
    <div className={configFieldStyle} role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`}>Cor de identificação</span>
      <div className="tw:flex tw:items-center tw:gap-2">
        <input
          type="color"
          className={swatchStyle}
          value={(color || NEUTRAL_SECTOR_COLOR).toLowerCase()}
          aria-label="Escolher a cor"
          title="Escolher a cor"
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
        <Input
          className="tw:w-[6.75rem] tw:uppercase"
          value={value}
          placeholder="#RRGGBB"
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-label="Código da cor"
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : errorId}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button variant="outline" className="tw:w-10 tw:shrink-0 tw:px-0" aria-label="Usar a cor padrão" title="Usar a cor padrão" disabled={!value} onClick={() => onChange("")}>
          <RotateCcw size={15} aria-hidden="true" />
        </Button>
      </div>
      <div className="tw:flex tw:h-16 tw:overflow-hidden tw:rounded-[var(--ui-radius-md)] tw:border tw:border-solid tw:border-card-border tw:bg-card-surface" aria-hidden="true">
        <SectorStrip name={sectorName.trim() || "Setor"} color={color} />
        <span className="form-hint tw:self-center tw:px-3">Prévia no card</span>
      </div>
      {!valid && <small id={errorId} className="form-error" role="alert">Use o formato #RRGGBB.</small>}
    </div>
  );
}
