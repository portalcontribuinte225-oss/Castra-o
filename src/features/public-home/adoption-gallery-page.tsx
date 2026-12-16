import { useEffect, useState } from "react";
import { PawPrint } from "lucide-react";
import { FUNDAI_SLUG } from "../../../shared/adoption-contract.js";
import { api } from "../../api";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import { PublicAdoptions } from "./public-adoptions";

// Never substitute the visitor's saved or nearby municipality for the one in this link.
export function galleryMunicipality(items: AnyRecord[]) {
  return items.find(item => item.slug === FUNDAI_SLUG && item.active !== false && item.id) ?? null;
}

export function AdoptionGalleryPage() {
  const [city, setCity] = useState<AnyRecord | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    document.title = "Adoção responsável • FUNDAI";
    api.getMunicipalities(signal).then(items => {
      if (!signal.aborted) setCity(galleryMunicipality(items));
    }).catch(() => { if (!signal.aborted) setCity(null); });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="login-page">
      <header className="public-topbar">
        <div className="public-topbar-identity">
          {city?.brasao ? <img className="brand-brasao" src={city.brasao} alt="" />
            : <div className="brand-mark"><PawPrint size={20} aria-hidden="true" /></div>}
          <div className="tw:min-w-0">
            <h1 className="tw:m-0 tw:text-base tw:font-bold">Adoção responsável</h1>
            <span className="public-topbar-department">FUNDAI · Proteção Animal</span>
          </div>
        </div>
      </header>
      <section className="public-adoption-section">
        {city ? <PublicAdoptions municipalityId={city.id} fundai /> : city === undefined
          ? <p role="status">Carregando a página de adoção…</p>
          : <div role="alert">
            <p>Não foi possível abrir a página de adoção da FUNDAI.</p>
            <Button onClick={() => { setCity(undefined); setAttempt(current => current + 1); }}>Tentar novamente</Button>
          </div>}
      </section>
    </main>
  );
}
