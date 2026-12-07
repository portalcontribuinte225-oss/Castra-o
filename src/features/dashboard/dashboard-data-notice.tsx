import { Button } from "../../components/button";

export function DashboardDataNotice({ loading, error, retry }: { loading: boolean; error?: string; retry?: () => void }) {
  if (loading) return <p className="dash-empty" role="status">Carregando indicadores…</p>;
  if (error) return (
    <div className="tw:grid tw:justify-items-start tw:gap-2">
      <p className="tw:m-0 tw:text-sm tw:text-ui-muted" role="alert">{error}</p>
      {retry && <Button type="button" variant="outline" onClick={retry}>Tentar novamente</Button>}
    </div>
  );
  return null;
}
