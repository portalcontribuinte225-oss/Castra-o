import { useEffect, useState } from "react";
import { api } from "../../api";
import type { AnyRecord } from "../../types";
import { normalizeText } from "../../utils";

const MUNICIPALITY_STORAGE_KEY = "castragestao:municipalityId";

export function usePublicMunicipality(enabled: boolean, accessSlug = "", hasSharedAdoption = false) {
  const [municipalities, setMunicipalities] = useState<AnyRecord[]>([]);
  const [selection, selectMunicipality] = useState("");
  const selectedMunicipalityId = municipalities.some(({ id }) => id === selection) ? selection : "";

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.getMunicipalities(signal).then((items) => {
      if (signal.aborted || !Array.isArray(items)) return;
      setMunicipalities(items);

      const savedId = localStorage.getItem(MUNICIPALITY_STORAGE_KEY);
      const linked = accessSlug && items.find(({ slug }) => slug === accessSlug);
      const saved = items.find(({ id }) => id === savedId);
      if (savedId && !saved) localStorage.removeItem(MUNICIPALITY_STORAGE_KEY);
      const initialId = linked?.id || saved?.id;
      if (initialId) selectMunicipality((current) => current || initialId);
    }).catch(() => {});

    return () => controller.abort();
  }, [enabled, accessSlug]);

  useEffect(() => {
    if (selectedMunicipalityId) localStorage.setItem(MUNICIPALITY_STORAGE_KEY, selectedMunicipalityId);
  }, [selectedMunicipalityId]);

  useEffect(() => {
    if (!enabled || selection || hasSharedAdoption || !municipalities.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    void locateMunicipality(municipalities, signal).then((id) => {
      if (id && !signal.aborted) selectMunicipality((current) => current || id);
    });
    return () => controller.abort();
  }, [enabled, selection, hasSharedAdoption, municipalities]);

  return { municipalities, selectedMunicipalityId, selectMunicipality };
}

function matchMunicipality(municipalities: AnyRecord[], cityName: string, stateCode: string) {
  const city = normalizeText(String(cityName || ""));
  if (!city) return "";
  const state = String(stateCode || "").replace(/^BR-/i, "").toUpperCase().trim();
  const candidates = municipalities.filter((item) => !state || !item.state || item.state.toUpperCase() === state);
  const match = candidates.find((item) => normalizeText(item.name) === city)
    || candidates.find((item) => normalizeText(item.name).includes(city))
    || candidates.find((item) => city.includes(normalizeText(item.name)));
  return match?.id || "";
}

function getBrowserPosition() {
  return new Promise<GeolocationPosition | null>((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 8000 });
  });
}

async function fetchLocation(url: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function locateMunicipality(municipalities: AnyRecord[], signal: AbortSignal) {
  const position = await getBrowserPosition().catch(() => null);
  if (signal.aborted) return "";
  if (position) {
    const { latitude, longitude } = position.coords;
    const params = new URLSearchParams({
      lat: String(latitude),
      lon: String(longitude),
      format: "json",
      "accept-language": "pt",
    });
    const data = await fetchLocation(`https://nominatim.openstreetmap.org/reverse?${params}`, signal);
    const address = data?.address;
    const city = address?.city || address?.town || address?.municipality || address?.county;
    const state = address?.state_code || address?.["ISO3166-2-lvl4"];
    const id = matchMunicipality(municipalities, city, state);
    if (id || signal.aborted) return id;
  }

  const approximate = await fetchLocation("https://ipapi.co/json/", signal);
  return approximate?.error ? "" : matchMunicipality(municipalities, approximate?.city, approximate?.region_code);
}
