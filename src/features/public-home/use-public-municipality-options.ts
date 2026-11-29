import { useEffect, useState } from "react";
import { api } from "../../api";
import { CONFIG_KEYS } from "../../domain";
import type { AnyRecord } from "../../types";

const PUBLIC_OPTION_CONFIGS = [
  ["scheduleRules", CONFIG_KEYS.scheduleRules],
  ["requestTypes", CONFIG_KEYS.requestTypes],
  ["documentTypes", CONFIG_KEYS.documentTypes],
  ["speciesOptions", CONFIG_KEYS.species],
  ["sizeOptions", CONFIG_KEYS.sizes],
  ["breeds", CONFIG_KEYS.breeds],
] as const;

type OptionKey = "scheduleDays" | (typeof PUBLIC_OPTION_CONFIGS)[number][0];
type MunicipalityOptions = Record<OptionKey, AnyRecord[]>;

const EMPTY_OPTIONS: MunicipalityOptions = {
  scheduleDays: [],
  scheduleRules: [],
  requestTypes: [],
  documentTypes: [],
  speciesOptions: [],
  sizeOptions: [],
  breeds: [],
};

export function usePublicMunicipalityOptions(municipalityId: string) {
  const [result, setResult] = useState<{ municipalityId: string; options: MunicipalityOptions } | null>(null);

  useEffect(() => {
    setResult(null);
    if (!municipalityId) return;

    const controller = new AbortController();
    const { signal } = controller;

    function loadOption(key: OptionKey, response: Promise<unknown>) {
      response.then((items) => {
        if (signal.aborted || !Array.isArray(items)) return;
        setResult((previous) => ({
          municipalityId,
          options: {
            ...(previous?.municipalityId === municipalityId ? previous.options : EMPTY_OPTIONS),
            [key]: items,
          },
        }));
      }).catch(() => {
        // Each public option can load independently of the other requests.
      });
    }

    loadOption("scheduleDays", api.getSchedule(municipalityId, signal));
    for (const [option, config] of PUBLIC_OPTION_CONFIGS) {
      loadOption(option, api.getConfig(config, municipalityId, signal));
    }

    return () => controller.abort();
  }, [municipalityId]);

  return result?.municipalityId === municipalityId ? result.options : EMPTY_OPTIONS;
}
