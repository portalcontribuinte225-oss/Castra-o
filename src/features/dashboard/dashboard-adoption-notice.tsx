import { Button } from "../../components/button";
import type { DashboardAdoptionState } from "./dashboard-adoption-data";

export function DashboardAdoptionNotice({ state }: { state: DashboardAdoptionState }) {
  if (state.loading) return <p className="dash-empty" role="status">Carregando indicadores…</p>;
  if ("error" in state) return (
    <div className="tw:grid tw:justify-items-start tw:gap-2">
      <p className="tw:m-0 tw:text-sm tw:text-ui-muted" role="alert">{state.error}</p>
      <Button type="button" variant="outline" onClick={state.retry}>Tentar novamente</Button>
    </div>
  );
  return null;
}
