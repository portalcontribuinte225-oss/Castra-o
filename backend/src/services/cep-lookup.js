// The address of a CEP, from ViaCEP (the same service the site asks in the browser), for the forms the server answers itself.
const VIACEP_URL = "https://viacep.com.br/ws";

export const CepLookupStatus = Object.freeze({ FOUND: "found", NOT_FOUND: "not_found", UNAVAILABLE: "unavailable" });

export async function lookupCep(cep, { fetchImpl = globalThis.fetch, timeoutMs = 3000 } = {}) {
  const digits = String(cep ?? "").replace(/\D/g, "");
  if (digits.length !== 8) return { status: CepLookupStatus.NOT_FOUND };
  try {
    const response = await fetchImpl(`${VIACEP_URL}/${digits}/json/`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return { status: response.status === 400 ? CepLookupStatus.NOT_FOUND : CepLookupStatus.UNAVAILABLE };
    const data = await response.json();
    if (data?.erro) return { status: CepLookupStatus.NOT_FOUND };
    return {
      status: CepLookupStatus.FOUND,
      address: { address: data.logradouro || "", neighborhood: data.bairro || "", city: data.localidade || "", state: data.uf || "" },
    };
  } catch {
    return { status: CepLookupStatus.UNAVAILABLE };
  }
}
