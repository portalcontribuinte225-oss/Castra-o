import { useEffect, useState } from "react";
import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { PublicAdoptionVisit } from "./adoption-visit-data";

export function AdoptionVisitInvitation({ token }: { token: string }) {
  const [visit, setVisit] = useState<PublicAdoptionVisit | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void api.getAdoptionInvitation(token, controller.signal).then((data) => {
      if (!controller.signal.aborted) setVisit(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(apiErrorMessage(failure, "Não foi possível consultar o convite."));
    });
    return () => controller.abort();
  }, [token]);

  async function confirm() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      setVisit(await api.confirmAdoptionInvitation(token));
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível confirmar a visita."));
    } finally {
      setBusy(false);
    }
  }

  return <main className="tw:mx-auto tw:w-full tw:max-w-xl tw:p-4">
    <Card className="tw:grid tw:gap-3 tw:p-5">
      <h1 className="tw:m-0 tw:text-xl">Visita de adoção</h1>
      {!visit && !error && <p role="status">Carregando convite...</p>}
      {visit && <>
        <strong>{visit.animalName}</strong>
        <p className="tw:m-0">{[displayScheduleDate(visit.date), visit.time, visit.locationName, visit.locationAddress].filter(Boolean).join(" · ")}</p>
        {visit.status === AdoptionVisitStatus.CONFIRMED
          ? <p className="tw:m-0" role="status">Visita confirmada.</p>
          : <Button onClick={confirm} disabled={busy}>{busy ? "Confirmando..." : "Confirmar visita"}</Button>}
      </>}
      {error && <p role="alert">{error}</p>}
    </Card>
  </main>;
}
