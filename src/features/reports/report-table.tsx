import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight } from "lucide-react";
import { GridPagination } from "../../components/grid-pagination";
import { localGridPage, lastGridPage, useGridPagination } from "../../components/use-grid-pagination";
import { columns, displayCell, type Column, type ReportRow } from "./report-model";
import type { OperationalReport, ReportSort } from "./operational-report";

function RowDetail({ row, visible }: { row: ReportRow; visible: Column[] }) {
  return <div className="rp-detail">
    <dl>{visible.map((key) => <div key={key}><dt>{columns[key]}</dt><dd>{displayCell(key, row.cells[key])}</dd></div>)}</dl>
    <strong>Registros da consulta</strong>
    <ul>{row.items.map(({ values: v, estimated }, index) => <li key={index}>
      <b>{v.protocol} · {v.animal}</b>
      <span>{[v.chip, v.chipState, v.type, v.outcome || v.stage].filter(Boolean).join(" · ")}</span>
      {estimated.length > 0 && <small>Data estimada · {estimated.map((field) => columns[field]).join(", ")}</small>}
    </li>)}</ul>
  </div>;
}

export function ReportTable({ report, sort, onSort, resetKey }: {
  report: OperationalReport; sort?: ReportSort; onSort: (sort: ReportSort) => void; resetKey: string;
}) {
  const [expanded, setExpanded] = useState<string>();
  const pagination = useGridPagination("reports", resetKey);
  const { visible, rows } = report;
  const page = Math.min(pagination.page, lastGridPage(rows.length, pagination.pageSize));
  const shown = localGridPage(rows, page, pagination.pageSize);
  const first = (page - 1) * pagination.pageSize + 1;
  return <>
    <div className="rp-grid" role="region" aria-label="Resultados do relatório" tabIndex={0} key={page + resetKey + pagination.pageSize}>
      <table>
        <thead><tr><th aria-label="Detalhes" />
          {visible.map((key) => {
            const ordered = sort?.field === key;
            const Icon = !ordered ? ArrowUpDown : sort.descending ? ArrowDown : ArrowUp;
            return <th key={key} scope="col" aria-sort={ordered ? sort.descending ? "descending" : "ascending" : "none"}>
              <button type="button" onClick={() => onSort({ field: key, descending: ordered && !sort.descending })}>
                {columns[key]}<Icon size={13} aria-hidden />
              </button>
            </th>;
          })}
        </tr></thead>
        <tbody>{shown.map((row, i) => {
          const open = expanded === row.key;
          return <Fragment key={row.key}>
            <tr>
              <td><button type="button" aria-expanded={open} aria-label={`Detalhes da linha ${first + i}`}
                onClick={() => setExpanded(open ? undefined : row.key)}>
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button></td>
              {visible.map((key) => {
                const value = displayCell(key, row.cells[key]);
                return <td key={key} title={value}><span>{value}</span></td>;
              })}
            </tr>
            {open && <tr><td className="rp-detail-cell" colSpan={visible.length + 1}><RowDetail row={row} visible={visible} /></td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div>
    <footer className="rp-pagination">
      <GridPagination {...pagination} page={page} total={rows.length} />
      <small aria-live="polite">{first}–{first + shown.length - 1} de {rows.length}</small>
    </footer>
  </>;
}

export function ReportMetrics({ report }: { report: OperationalReport }) {
  return <div>
    <dl className="rp-metrics">{report.metrics.map(([label, value], i) => <div key={label}>
      <dt>{label}</dt>
      <dd>{displayCell(i === 5 ? "amount" : "procedureCount", value)}</dd>
    </div>)}</dl>
    <details className="rp-info"><summary>Como os totais foram calculados</summary>
      <p>Um animal com cadastro identificado conta uma vez por município, mesmo com vários protocolos.
        O Dashboard pode contar vários atendimentos do mesmo animal. Pendentes incluem aguardando e agendado.
        Taxas previstas não comprovam pagamento.</p>
      {report.detail && <p>{report.detail}</p>}
    </details>
    {report.notes.map((note) => <small className="rp-note" key={note}>{note}</small>)}
  </div>;
}
