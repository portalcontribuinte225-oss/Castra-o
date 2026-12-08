import { MAX_MICROCHIP_LENGTH, MicrochipDeclaration, MICROCHIP_FORMAT_MESSAGE, isValidMicrochip, normalizeChip } from "../../../shared/animal-contract.js";
import { RequestTextField } from "../request-steps/request-text-field";

type ChipDraft = { hasChip?: string; microchip?: string };

export function microchipIssue({ hasChip, microchip }: ChipDraft) {
  return hasChip === MicrochipDeclaration.YES && !isValidMicrochip(normalizeChip(microchip)) ? MICROCHIP_FORMAT_MESSAGE : "";
}

export function RequestMicrochipField({ animal, submitAttempted, onChange, showDisabledInput = false, readOnly = false, checkboxLabel = "Microchipado" }: {
  animal: ChipDraft;
  submitAttempted: boolean;
  onChange: (field: string, value: string) => void;
  showDisabledInput?: boolean;
  checkboxLabel?: string;
  readOnly?: boolean;
}) {
  const checked = animal.hasChip === MicrochipDeclaration.YES;
  return (
    <div className={`request-microchip-field tw:grid tw:min-w-0 tw:content-start ${showDisabledInput ? "tw:gap-1" : "tw:gap-2"}`}>
      <label className={`tw:flex tw:items-center tw:gap-2 tw:text-ui-text ${showDisabledInput ? "tw:text-[0.8125rem] tw:font-medium" : "tw:min-h-10 tw:text-sm"}`}>
        <input type="checkbox" className={showDisabledInput ? "tw:size-3.5 tw:shrink-0 tw:accent-ui-accent" : undefined}
          checked={checked} disabled={readOnly} onChange={(event) => {
            onChange("hasChip", event.target.checked ? MicrochipDeclaration.YES : MicrochipDeclaration.NO);
            if (!event.target.checked) onChange("microchip", "");
          }} />
        {checkboxLabel}
      </label>
      {(checked || showDisabledInput) && (
        <RequestTextField
          className={showDisabledInput ? "tw:[&>input:disabled]:bg-card-page tw:[&>input:disabled]:cursor-not-allowed" : undefined}
          label="Número do microchip"
          hideLabel={showDisabledInput}
          value={checked ? animal.microchip || "" : ""}
          required={checked}
          disabled={!checked}
          readOnly={readOnly}
          autoComplete="off"
          maxLength={MAX_MICROCHIP_LENGTH}
          error={submitAttempted ? microchipIssue(animal) : undefined}
          onChange={(event) => onChange("microchip", normalizeChip(event.target.value))}
        />
      )}
    </div>
  );
}
