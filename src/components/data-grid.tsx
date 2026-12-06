import type { ReactNode, MouseEvent } from "react";
import "./data-grid.css";

export function DataGridRow({ label, onOpen, children }: {
  label: string; onOpen: (row: HTMLTableRowElement) => void; children: ReactNode;
}) {
  function openFromClick(event: MouseEvent<HTMLTableRowElement>) {
    if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, label, [role=button], [contenteditable=true]")) return;
    onOpen(event.currentTarget);
  }
  return <tr className="data-grid-openable-row" tabIndex={0} aria-label={label} onClick={openFromClick}
    onKeyDown={(event) => {
      if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      onOpen(event.currentTarget);
    }}>{children}</tr>;
}

export function DataGridState({ loading, error, retry }: { loading?: boolean; error?: string; retry?: () => void }) {
  return <div className="data-grid-state" role={error ? "alert" : "status"}>
    <span>{loading ? "Carregando registros..." : error || "Nenhum registro encontrado."}</span>
    {error && retry && <button type="button" className="data-grid-link" onClick={retry}>Tentar novamente</button>}
  </div>;
}

export function DataGrid({ label, columns, children, className = "", stickyHeader = false }: {
  label: string;
  columns: readonly ReactNode[];
  children: ReactNode;
  className?: string;
  stickyHeader?: boolean;
}) {
  return <div className="data-grid-scroll" data-sticky-header={stickyHeader || undefined} role="region" aria-label={label} tabIndex={0}>
    <table className={`data-grid-table ${className}`.trim()} aria-label={label}>
      <thead><tr>{columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
      {children}
    </table>
  </div>;
}
