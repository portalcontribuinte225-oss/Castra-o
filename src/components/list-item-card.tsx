import type { ReactNode } from "react";
import { Card } from "./card";

type ListItemField = { label: string; value: ReactNode; emphasis?: boolean };

export const listItemCardsStyle = "tw:grid tw:min-w-0 tw:gap-2.5";

export function ListItemCard({ label, fields, onOpen, desktopColumns, children }: {
  label: string;
  fields: ListItemField[];
  onOpen: () => void;
  desktopColumns: string;
  children?: ReactNode;
}) {
  return <Card as="button" aria-label={label} onClick={onOpen}
    className={`tw:grid tw:min-h-[76px] tw:min-w-0 tw:w-full tw:items-center tw:gap-3 tw:px-4 tw:py-3.5 tw:text-left tw:touch-manipulation tw:hover:border-ui-accent tw:hover:bg-card-page tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent tw:min-[761px]:grid-cols-2 tw:min-[1101px]:items-start ${desktopColumns}`}>
    {fields.map(({ label: fieldLabel, value, emphasis }) => (
      <span key={fieldLabel} className="tw:grid tw:min-w-0 tw:gap-1">
        <span className="tw:text-xs tw:font-medium tw:text-ui-muted">{fieldLabel}</span>
        <span className={emphasis
          ? "tw:wrap-anywhere tw:text-sm tw:font-semibold tw:text-ui-accent-strong"
          : "tw:wrap-anywhere tw:text-sm tw:text-ui-ink"
        }>{value}</span>
      </span>
    ))}
    {children}
  </Card>;
}
