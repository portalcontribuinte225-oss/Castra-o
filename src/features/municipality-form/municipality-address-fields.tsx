import type { Dispatch, SetStateAction } from "react";
import { ConfigField } from "../../components/ui";
import { formatCep } from "../../utils";
import { CepLookupStatus, useCepLookup } from "../address/use-cep-lookup";
import { withCepAddress } from "./municipality-address";
import type { MunicipalityForm } from "./municipality-address";

interface MunicipalityAddressFieldsProps {
  form: MunicipalityForm;
  setForm: Dispatch<SetStateAction<MunicipalityForm>>;
  // Only the support sets the city and the state of a municipality; the others see them.
  canEditCity: boolean;
}

// The address of a municipality in separate fields. The CEP comes first: once it has 8 digits the street, the neighborhood and, for
// the support, the city and the state are filled from it. A failed search never blocks typing the address by hand.
export function MunicipalityAddressFields({ form, setForm, canEditCity }: MunicipalityAddressFieldsProps) {
  const { status, cancelLookup, searchCep } = useCepLookup();
  const patch = (changes: Partial<MunicipalityForm>) => setForm((current) => ({ ...current, ...changes }));

  function changeAddress(changes: Partial<MunicipalityForm>) {
    cancelLookup();
    patch(changes);
  }

  function changeCep(value: string) {
    const cep = formatCep(value);
    patch({ cep });
    void searchCep(cep, (found) => {
      setForm((current) => withCepAddress(current, found, canEditCity));
    });
  }

  return (
    <>
      <div className="modal-form-grid">
        <ConfigField label="CEP" value={form.cep} placeholder="00000-000" onChange={changeCep} />
        <ConfigField label="Número" value={form.addressNumber} placeholder="Número" onChange={(value) => patch({ addressNumber: value })} />
      </div>
      {status === CepLookupStatus.LOADING && <p className="helper-text" role="status">Buscando o CEP...</p>}
      {status === CepLookupStatus.NOT_FOUND && <p className="helper-text" role="status">CEP não encontrado. Preencha o endereço manualmente.</p>}
      <ConfigField label="Rua" value={form.address} placeholder="Rua, avenida..." onChange={(value) => changeAddress({ address: value })} />
      <div className="modal-form-grid">
        <ConfigField label="Complemento" value={form.addressComplement} placeholder="Sala, bloco..." onChange={(value) => patch({ addressComplement: value })} />
        <ConfigField label="Bairro" value={form.neighborhood} placeholder="Bairro" onChange={(value) => changeAddress({ neighborhood: value })} />
      </div>
      {canEditCity ? (
        <div className="modal-form-grid">
          <ConfigField label="Município" value={form.name} placeholder="Município" onChange={(value) => changeAddress({ name: value })} />
          <ConfigField label="UF" value={form.state} placeholder="UF" onChange={(value) => changeAddress({ state: value.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 2) })} />
        </div>
      ) : (
        <p className="helper-text">{[form.name, form.state].filter(Boolean).join(" / ")}</p>
      )}
    </>
  );
}
