import type { ReactNode } from "react";
import "./data-grid.css";

export function DataGrid({ label, columns, children, className = "" }: {
  label: string;
  columns: readonly ReactNode[];
  children: ReactNode;
  className?: string;
}) {
  return <div className="data-grid-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className={`data-grid-table ${className}`.trim()} aria-label={label}>
      <thead><tr>{columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
      {children}
    </table>
  </div>;
}
