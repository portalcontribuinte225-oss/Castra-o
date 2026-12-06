import { MAX_MICROCHIP_LENGTH, MicrochipDeclaration, MICROCHIP_FORMAT_MESSAGE, isValidMicrochip, normalizeChip } from "../../../shared/animal-contract.js";
import { RequestTextField } from "../request-steps/request-text-field";

type ChipDraft = { hasChip?: string; microchip?: string };

export function microchipIssue({ hasChip, microchip }: ChipDraft) {
  return hasChip === MicrochipDeclaration.YES && !isValidMicrochip(normalizeChip(microchip)) ? MICROCHIP_FORMAT_MESSAGE : "";
}

export function RequestMicrochipField({ animal, submitAttempted, onChange }: {
  animal: ChipDraft;
  submitAttempted: boolean;
  onChange: (field: string, value: string) => void;
}) {
  const checked = animal.hasChip === MicrochipDeclaration.YES;
  return <div className="tw:grid tw:min-w-0 tw:content-start tw:gap-2">
    <label className="tw:flex tw:min-h-10 tw:items-center tw:gap-2 tw:text-sm tw:text-ui-text">
      <input type="checkbox" checked={checked} onChange={(event) => {
        onChange("hasChip", event.target.checked ? MicrochipDeclaration.YES : MicrochipDeclaration.NO);
        if (!event.target.checked) onChange("microchip", "");
      }} />
      Microchipado
    </label>
    {checked && <RequestTextField label="Número do microchip" value={animal.microchip || ""} required
      autoComplete="off" maxLength={MAX_MICROCHIP_LENGTH} error={submitAttempted ? microchipIssue(animal) : undefined}
      onChange={(event) => onChange("microchip", normalizeChip(event.target.value))} />}
  </div>;
}
