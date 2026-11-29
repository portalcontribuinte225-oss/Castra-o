import { PawPrint } from "lucide-react";
import { Button } from "../../components/button";

type AdoptionChoice = {
  value: string;
  label: string;
  icon?: typeof PawPrint;
};

export const adoptionSelectedButtonStyle = "tw:border-card-border tw:bg-card-surface tw:font-medium tw:text-ui-text tw:hover:bg-card-page tw:aria-pressed:border-ui-accent tw:aria-pressed:bg-ui-accent-soft tw:aria-pressed:text-ui-accent-strong";

export const adoptionPrimaryButtonStyle = "tw:border-[color:var(--action-primary-border)] tw:bg-[var(--action-primary)] tw:font-semibold tw:text-[color:var(--action-primary-ink)] tw:enabled:hover:bg-[var(--action-primary-hover)]";

export const adoptionIconButtonStyle = "tw:w-10 tw:shrink-0 tw:px-0";

export function AdoptionChoiceGroup({ label, choices, value, onChange }: { label: string; choices: AdoptionChoice[]; value: string; onChange: (value: string) => void }) {
  return (
    <div role="group" aria-label={label} className="tw:flex tw:flex-wrap tw:gap-1.5">
      {choices.map((choice) => {
        const Icon = choice.icon;
        return (
          <Button key={choice.value} variant="custom" aria-pressed={value === choice.value} className={adoptionSelectedButtonStyle} onClick={() => onChange(choice.value)}>
            {Icon && <Icon size={15} aria-hidden={true} />}
            {choice.label}
          </Button>
        );
      })}
    </div>
  );
}
