import { useEffect, useMemo, useState } from "react";
import { Columns3, Download, FileSpreadsheet, FileText, ListFilter } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { SidePanel } from "../../components/side-panel";
import { OpenFiltersButton } from "../../components/filters-toolbar";
import type { AnyRecord } from "../../types";
import { toggleSelection } from "../../utils";
import { ActiveFiltersBar } from "../request-filters/active-filters-bar";
import { ReportFilterFields } from "./report-filter-fields";
import { clearFilter, filterOptions, filterTags, reportPeriod } from "./report-filters";
import { buildReportItems } from "./report-items";
import { columns, defaults, emptyReportQuery, modeLabels, ReportMode, type Column, type ReportQuery } from "./report-model";
import { buildOperationalReport, type ReportSort } from "./operational-report";
import { ReportMetrics, ReportTable } from "./report-table";
import { exportData, saveExport, type ExportFormat } from "./report-export";
import "./reports.css";

enum Panel { Filters, Columns, Export }

function ColumnPanel({ visible, mode, onSave, onClose }: {
  visible: Column[]; mode: ReportMode; onSave: (fields: Column[]) => void; onClose: () => void;
}) {
  const [selected, setSelected] = useState(visible);
  return <SidePanel title="Colunas" label={modeLabels[mode]} closeLabel="Fechar colunas" onClose={onClose}
    footer={<><Button variant="outline" onClick={() => setSelected(defaults[mode])}>Restaurar padrão</Button>
      <Button className="tw:flex-1" disabled={!selected.length} onClick={() => onSave(selected)}>Aplicar ({selected.length})</Button></>}>
    <div className="rp-columns">
      <p>Escolha as colunas da tabela e dos arquivos exportados.</p>
      {(Object.keys(columns) as Column[]).map((key) => <label key={key} className="rp-check">
        <input type="checkbox" checked={selected.includes(key)} onChange={() => setSelected(toggleSelection(selected, key))} />{columns[key]}
      </label>)}
    </div>
  </SidePanel>;
}

function ReportsWorkspace(props: AnyRecord) {
  const { selectedMunicipalityId = "", municipalities = [], globalSearch = "", onReportSearchChange,
    requestStatus = {}, refreshRequests } = props;
  const [mode, setMode] = useState(ReportMode.Request);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [applied, setApplied] = useState<ReportQuery | null>(null);
  const [fields, setFields] = useState(defaults);
  const [sort, setSort] = useState<ReportSort>();
  const [revision, setRevision] = useState(0);
  const [download, setDownload] = useState<{ worker: Worker; name: string }>();
  const [failure, setFailure] = useState(false);
  const visible = fields[mode];
  const search = globalSearch.trim();
  const loadItems = applied !== null || panel === Panel.Filters;
  const items = useMemo(() => loadItems ? buildReportItems(props) : [],
    [loadItems, props.requests, props.requestTypes, props.teams, municipalities, selectedMunicipalityId, props.scheduleDays, props.scheduleRules]);
  const catalog = useMemo(() => panel === Panel.Filters ? filterOptions(items, props) : null,
    [items, panel, props.requestTypes, props.neighborhoods, props.breeds, props.speciesOptions]);
  const report = useMemo(() => applied ? buildOperationalReport(items, applied, mode, visible, sort) : null,
    [items, applied, mode, visible, sort]);
  const municipality = municipalities.find((m) => m.id === selectedMunicipalityId)?.name
    || (selectedMunicipalityId ? items[0]?.values.municipality || "Município selecionado" : "Todos os municípios");
  const tags = applied ? filterTags(applied) : [];
  const ready = !requestStatus.loading && !requestStatus.error;
  const close = () => setPanel(null);
  function apply(query: ReportQuery | null) {
    onReportSearchChange?.(query?.search || "");
    setApplied(query);
    setRevision((current) => current + 1);
    close();
  }
  useEffect(() => () => download?.worker.terminate(), [download]);
  function startExport(format: ExportFormat) {
    if (!ready || !report?.rows.length || !applied || download) return;
    setFailure(false);
    close();
    try {
      const worker = new Worker(new URL("./report-export.worker.ts", import.meta.url), { type: "module" });
      setDownload({ worker, name: format.toUpperCase() });
      worker.onerror = () => { setFailure(true); setDownload(undefined); };
      worker.onmessage = ({ data }) => {
        if (data instanceof Blob) saveExport(data, format, mode);
        else setFailure(true);
        setDownload(undefined);
      };
      worker.postMessage({ format, data: exportData(report, applied, municipality, new Date()) });
    } catch {
      setFailure(true);
      setDownload(undefined);
    }
  }
  return <section className="rp-view">
    <Card className="rp-controls">
      <div className="rp-toolbar">
        <select className="rp-mode" aria-label="Tipo de relatório" value={mode}
          onChange={(e) => { setMode(e.target.value as ReportMode); setSort(undefined); }}>
          {Object.entries(modeLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
        <Button variant="outline" onClick={() => setPanel(Panel.Columns)}><Columns3 size={15} />Colunas</Button>
        <Button variant="outline" disabled={!ready || !report?.rows.length || !!download} onClick={() => setPanel(Panel.Export)}>
          <Download size={15} />{download ? `Gerando ${download.name}…` : "Exportar"}
        </Button>
        <nav aria-label="Filtros de relatórios"><OpenFiltersButton drawerOpen={panel === Panel.Filters}
          activePillCount={tags.length} onOpenDrawer={() => setPanel(Panel.Filters)} /></nav>
      </div>
      {search !== (applied?.search || "") && <button type="button" className="rp-more" onClick={() => apply({ ...(applied || emptyReportQuery), search })}>
        {search ? "Aplicar busca geral ao relatório" : "Remover busca geral do relatório"}
      </button>}
      {applied && <ActiveFiltersBar pills={tags} canClear={tags.length > 0} onClearAll={() => apply(null)}
        onClearDimension={(key) => apply(clearFilter(applied, key))} />}
      {failure && <p role="alert" className="rp-error">Não foi possível exportar. Revise a consulta e tente novamente.</p>}
    </Card>
    {!ready ? <div role="status" className="rp-empty">{requestStatus.error || "Carregando dados…"}
      {requestStatus.error && <Button variant="outline" onClick={() => refreshRequests?.()}>Tentar novamente</Button>}</div>
      : !report?.rows.length ? <div className="rp-empty" role="status"><ListFilter size={28} aria-hidden />
        <strong>{applied ? "Nenhum registro encontrado" : "Escolha o tipo de relatório e abra os filtros para começar."}</strong>
        {report?.notes.map((note) => <small key={note}>{note}</small>)}
        <Button variant="outline" onClick={() => setPanel(Panel.Filters)}>{applied ? "Ajustar filtros" : "Abrir filtros"}</Button>
      </div> : <Card className="rp-results">
        <ReportMetrics report={report} />
        <ReportTable report={report} sort={sort} onSort={setSort} resetKey={mode + revision} />
      </Card>}
    {panel === Panel.Filters && catalog && <ReportFilterFields initial={{ ...(applied || emptyReportQuery), search }}
      items={items} mode={mode} catalog={catalog} onApply={apply} onClose={close} />}
    {panel === Panel.Columns && <ColumnPanel visible={visible} mode={mode} onClose={close}
      onSave={(next) => { setFields({ ...fields, [mode]: next }); if (sort && !next.includes(sort.field)) setSort(undefined); close(); }} />}
    {panel === Panel.Export && report && applied && <SidePanel title="Exportar" label={modeLabels[mode]} closeLabel="Fechar exportação" onClose={close}>
      <div className="rp-export">
        <strong>{municipality}</strong>
        <span>{reportPeriod(applied)}</span>
        <p>{report.rows.length} registros · {visible.length} colunas · Todas as páginas</p>
        <Button variant="outline" onClick={() => startExport("pdf")}><FileText size={17} />Baixar PDF</Button>
        <Button variant="outline" onClick={() => startExport("xlsx")}><FileSpreadsheet size={17} />Baixar Excel (.xlsx)</Button>
      </div>
    </SidePanel>}
  </section>;
}

export function ReportsView(props: AnyRecord) {
  return <ReportsWorkspace key={JSON.stringify([props.currentUser?.id, props.selectedMunicipalityId])} {...props} />;
}
