import { useState } from "react";
import type { SectionChange, SectionProps } from "./attendance-settings-types";

export interface DraftSectionProps extends SectionProps {
  onDirtyChange: (dirty: boolean) => void;
}

export function useAttendanceDraft<T>(initial: T, { onDirtyChange, save }: DraftSectionProps) {
  const [draft, setDraft] = useState<T | null>(null);

  function update(value: T) {
    const changed = JSON.stringify(value) !== JSON.stringify(initial);
    setDraft(changed ? value : null);
    onDirtyChange(changed);
  }

  function cancel() {
    setDraft(null);
    onDirtyChange(false);
  }

  async function submit(change: SectionChange) {
    if (await save(change)) cancel();
  }

  return { value: draft ?? initial, update, dirty: draft !== null, cancel, submit };
}
