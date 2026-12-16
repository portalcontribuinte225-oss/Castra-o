import { ChevronDown } from "lucide-react";
import { LIST_PAGE_SIZES } from "../../shared/list-page-contract.js";
import { Button } from "./button";
import { fieldFrameStyle } from "./input";
import { lastGridPage } from "./use-grid-pagination";
import "./data-grid.css";

export function GridPagination({ page, pageSize, total, setPage, setPageSize, busy }: {
  page: number; pageSize: number; total: number; setPage: (page: number) => void; setPageSize: (size: number) => void; busy?: boolean;
}) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return <nav className="data-grid-pagination tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-xs tw:whitespace-nowrap tw:text-ui-text" aria-label="Paginação">
    <label className="tw:flex tw:items-center tw:gap-2">
      Por página
      <span className="tw:relative">
        <select className={`${fieldFrameStyle} tw:w-18 tw:appearance-none tw:pr-8`}
          value={pageSize} aria-label="Registros por página" onChange={(event) => setPageSize(Number(event.target.value))}>
          {LIST_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" className="tw:pointer-events-none tw:absolute tw:top-1/2 tw:right-3 tw:-translate-y-1/2 tw:text-ui-muted" />
      </span>
    </label>
    <div className="tw:flex tw:items-center tw:gap-2">
      <Button variant="outline" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
      <span role="status" aria-atomic="true">
        Página {page}
        {!busy && <span className="tw:sr-only">
          {total ? `. Mostrando ${first}–${last} de ${total}` : ". Nenhum registro"}
        </span>}
      </span>
      <Button variant="outline" disabled={busy || page >= lastGridPage(total, pageSize)} onClick={() => setPage(page + 1)}>Próxima</Button>
    </div>
  </nav>;
}
