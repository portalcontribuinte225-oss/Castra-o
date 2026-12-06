import { LIST_PAGE_SIZES } from "../../shared/list-page-contract.js";
import { Button } from "./button";
import { fieldControlStyle } from "./input";
import { lastGridPage } from "./use-grid-pagination";

export function GridPagination({ page, pageSize, total, setPage, setPageSize, busy }: {
  page: number; pageSize: number; total: number; setPage: (page: number) => void; setPageSize: (size: number) => void; busy?: boolean;
}) {
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(total, page * pageSize);
  return <nav className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2" aria-label="Paginação">
    <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm">
      <span>Exibir</span>
      <select className={fieldControlStyle} value={pageSize} aria-label="Registros por página"
        onChange={(event) => setPageSize(Number(event.target.value))}>
        {LIST_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
      <span>por página</span>
    </label>
    {!busy && <span role="status" className="tw:text-sm">Mostrando {first}–{last} de {total}</span>}
    <div className="tw:flex tw:gap-2">
      <Button variant="outline" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
      <Button variant="outline" disabled={busy || page >= lastGridPage(total, pageSize)} onClick={() => setPage(page + 1)}>Próxima</Button>
    </div>
  </nav>;
}
