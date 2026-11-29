export interface CepAddress {
  address: string;
  neighborhood: string;
  city: string;
  state: string;
}

export async function lookupCep(digits: string, signal: AbortSignal): Promise<CepAddress | null> {
  try {
    const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, { signal });
    if (!response.ok) return null;
    const data = await response.json();
    if (data.erro) return null;
    return { address: data.logradouro || "", neighborhood: data.bairro || "", city: data.localidade || "", state: data.uf || "" };
  } catch {
    return null;
  }
}
