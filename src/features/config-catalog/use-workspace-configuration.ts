import { useEffect, useState } from "react";
import { api } from "../../api";
import { CONFIG_KEYS, CONFIG_KEYS_LIST, GLOBAL_MUNICIPALITY_FILTER_KEY, initialMunicipalities, initialTeams } from "../../domain";
import type { AnyRecord } from "../../types";
import { isGlobalRole } from "../../utils";
import { dedupeMunicipalityItems, normalizeTeams, scopeConfigItems, scopeScheduleRules, scopeTenantConfigValue } from "./municipality-config";

export function useWorkspaceConfiguration(currentUser: AnyRecord | null, onInvalidMunicipality: (id: string) => void) {
  const [requestTypes, setRequestTypes] = useState([]);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [speciesOptions, setSpeciesOptions] = useState([]);
  const [breeds, setBreeds] = useState([]);
  const [neighborhoods, setNeighborhoods] = useState([]);
  const [municipalities, setMunicipalities] = useState(initialMunicipalities);
  const [scheduleRules, setScheduleRules] = useState([]);
  const [permissionGroups, setPermissionGroups] = useState([]);
  const [teams, setTeams] = useState(() => normalizeTeams(initialTeams));
  const [tenantConfigReady, setTenantConfigReady] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setTenantConfigReady(false);
    let cancelled = false;
    if (isGlobalRole(currentUser.role)) {
      const loadGlobalMunicipalityConfigs = async () => {
        try {
          const municipalityList = await api.getMunicipalitiesAdmin();
          if (cancelled || !Array.isArray(municipalityList)) return;
          setMunicipalities(municipalityList);
          const savedMunicipalityId = localStorage.getItem(GLOBAL_MUNICIPALITY_FILTER_KEY);
          if (savedMunicipalityId && !municipalityList.some(({ id }) => id === savedMunicipalityId)) {
            onInvalidMunicipality("");
          }
          const configEntries = await Promise.all(municipalityList.map(async (municipality) => {
            const values = await Promise.all(CONFIG_KEYS_LIST.map((key) =>
              api.getConfig(key, municipality.id).then((value) => [key, value]).catch(() => [key, null]),
            ));
            return { municipality, values: Object.fromEntries(values) };
          }));
          if (cancelled) return;
          setRequestTypes(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.requestTypes], municipality)));
          setDocumentTypes(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.documentTypes], municipality)));
          setSpeciesOptions(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.species], municipality)));
          setBreeds(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.breeds], municipality)));
          setNeighborhoods(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.neighborhoods], municipality)));
          setTeams({
            sectors: dedupeMunicipalityItems(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.teams]?.sectors, municipality))),
            users: dedupeMunicipalityItems(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.teams]?.users, municipality))),
          });
          setScheduleRules(configEntries.flatMap(({ municipality, values }) => scopeScheduleRules(values[CONFIG_KEYS.scheduleRules], municipality.id)));
          setPermissionGroups(configEntries.flatMap(({ municipality, values }) => scopeConfigItems(values[CONFIG_KEYS.permissionGroups], municipality)));
        } finally {
          if (!cancelled) setTenantConfigReady(true);
        }
      };
      loadGlobalMunicipalityConfigs().catch(() => console.error("Não foi possível carregar as configurações municipais."));
      return () => { cancelled = true; };
    }
    const configLoaders: Array<[string, (value: any) => void]> = [
      [CONFIG_KEYS.requestTypes, setRequestTypes],
      [CONFIG_KEYS.documentTypes, setDocumentTypes],
      [CONFIG_KEYS.species, setSpeciesOptions],
      [CONFIG_KEYS.breeds, setBreeds],
      [CONFIG_KEYS.neighborhoods, setNeighborhoods],
      [CONFIG_KEYS.teams, (value) => setTeams(normalizeTeams(value))],
      [CONFIG_KEYS.permissionGroups, setPermissionGroups],
      [CONFIG_KEYS.scheduleRules, (rules) => setScheduleRules(scopeScheduleRules(rules, currentUser?.municipalityId || ""))],
    ];
    Promise.allSettled(configLoaders.map(([key, setter]) =>
      api.getConfig(key).then((value) => {
        if (!cancelled && value != null) setter(scopeTenantConfigValue(value, currentUser?.municipalityId || ""));
      }),
    )).finally(() => { if (!cancelled) setTenantConfigReady(true); });
    return () => { cancelled = true; };
  }, [currentUser?.id, currentUser?.municipalityId, currentUser?.role, onInvalidMunicipality]);

  return {
    requestTypes, setRequestTypes, documentTypes, setDocumentTypes, speciesOptions, setSpeciesOptions,
    breeds, setBreeds, neighborhoods, setNeighborhoods, municipalities, setMunicipalities,
    scheduleRules, setScheduleRules, permissionGroups, setPermissionGroups, teams, setTeams, tenantConfigReady,
  };
}
