import { X } from "lucide-react";
import { forwardRef } from "react";
import type { ComponentPropsWithoutRef } from "react";
import { Button } from "./button";

type CloseButtonProps = Pick<ComponentPropsWithoutRef<"button">, "aria-label" | "disabled" | "onClick">;

export const CloseButton = forwardRef<HTMLButtonElement, CloseButtonProps>(function CloseButton(
  { "aria-label": label = "Fechar", disabled, onClick },
  ref,
) {
  return (
    <Button ref={ref} variant="iconDanger" aria-label={label} data-ui-close-button="" disabled={disabled} onClick={onClick}>
      <X size={17} aria-hidden="true" />
    </Button>
  );
});
