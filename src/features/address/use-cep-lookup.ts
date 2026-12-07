import { useEffect, useRef, useState } from "react";
import { onlyDigits } from "../../utils";
import { lookupCep } from "./cep-lookup";
import type { CepAddress } from "./cep-lookup";

export enum CepLookupStatus {
  IDLE = "idle",
  LOADING = "loading",
  FOUND = "found",
  NOT_FOUND = "not_found",
}

export function useCepLookup(enabled = true, scope = "") {
  const currentLookup = useRef<AbortController | null>(null);
  const [status, setStatus] = useState(CepLookupStatus.IDLE);

  useEffect(() => {
    setStatus(CepLookupStatus.IDLE);
    return () => currentLookup.current?.abort();
  }, [enabled, scope]);

  function cancelLookup() {
    currentLookup.current?.abort();
    currentLookup.current = null;
    setStatus(CepLookupStatus.IDLE);
  }

  async function searchCep(cep: string, onFound: (address: CepAddress, signal: AbortSignal) => void | Promise<void>) {
    cancelLookup();
    const digits = onlyDigits(cep);
    if (!enabled || digits.length !== 8) return;

    const controller = new AbortController();
    currentLookup.current = controller;
    setStatus(CepLookupStatus.LOADING);
    const address = await lookupCep(digits, controller.signal);
    if (controller.signal.aborted) return;
    if (address) await onFound(address, controller.signal);
    if (controller.signal.aborted) return;

    currentLookup.current = null;
    setStatus(address ? CepLookupStatus.FOUND : CepLookupStatus.NOT_FOUND);
  }

  return { status, cancelLookup, searchCep };
}
