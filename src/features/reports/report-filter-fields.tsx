import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "../../components/button";
import { SidePanel } from "../../components/side-panel";
import { formatCpf, normalizeText, toggleSelection } from "../../utils";
import { normalizeChip } from "../../../shared/animal-contract.js";
import { addDays, municipalDay, toInputDate } from "../dashboard/dashboard-period";
import { neighborhoodKey } from "../neighborhoods/neighborhoods";
import { filterItems, filterOptions, groups, identityKeys, reportError } from "./report-filters";
import { columns, dates, emptyReportQuery, identifiers, unavailable, type Facet, type ReportItem, type ReportMode, type ReportQuery } from "./report-model";

type Update = (state: Partial<ReportQuery>) => void;
function PeriodFields({ query, update }: { query: ReportQuery; update: Update }) {
  const today = municipalDay(new Date());
  const year = today.getFullYear(), month = today.getMonth();
  const shortcuts: [string, Date, Date][] = [
    ["Hoje", today, today], ["Últimos 7 dias", addDays(today, -6), today],
    ["Mês atual", new Date(year, month, 1), new Date(year, month + 1, 0)],
    ["Mês anterior", new Date(year, month - 1, 1), new Date(year, month, 0)],
    ["Ano atual", new Date(year, 0, 1), new Date(year, 11, 31)],
  ];
  return <>
    <label>Data de referência
      <select value={query.reference} onChange={(e) => update({ reference: e.target.value as ReportQuery["reference"] })}>
        {Object.entries(dates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <div className="rp-range">
      <label>Início<input type="date" max={query.end || undefined} value={query.start} onChange={(e) => update({ start: e.target.value })} /></label>
      <label>Fim<input type="date" min={query.start || undefined} value={query.end} onChange={(e) => update({ end: e.target.value })} /></label>
    </div>
    <div className="rp-shortcuts">
      {shortcuts.map(([name, a, b]) => <button type="button" key={name}
        aria-pressed={query.start === toInputDate(a) && query.end === toInputDate(b)}
        onClick={() => update({ start: toInputDate(a), end: toInputDate(b) })}>{name}</button>)}
      <button type="button" aria-pressed={!query.start && !query.end} onClick={() => update({ start: "", end: "" })}>Todo o período</button>
    </div>
  </>;
}

function ReportChoices({ field, choices, query, update }: {
  field: Facet; choices: string[]; query: ReportQuery; update: Update;
}) {
  const [term, setTerm] = useState("");
  const [limit, setLimit] = useState(8);
  const selected = query.picks[field] || [];
  if (field === "size" && !choices.some((option) => option !== unavailable)) {
    return <small>Porte não informado no cadastro. Use a faixa de peso quando houver pesagem.</small>;
  }
  const rest = choices.filter((s) => !selected.includes(s) && normalizeText(s).includes(normalizeText(term)));
  const shown = [...selected, ...rest.slice(0, limit)];
  function toggle(value: string) {
    const picks = { ...query.picks, [field]: toggleSelection(selected, value) };
    if (field === "species") picks.breed = [];
    update({ picks });
  }
  return <div className="rp-choice-set" role="group" aria-label={columns[field]}>
    <strong>{columns[field]}</strong>
    {choices.length > 7 && <input type="search" aria-label={`Buscar · ${columns[field]}`} placeholder="Pesquisar opções"
      value={term} onChange={(e) => { setTerm(e.target.value); setLimit(8); }} />}
    {shown.map((value) => <label key={value} className="rp-check">
      <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} />{value}
    </label>)}
    {!shown.length && <small>Nenhuma opção encontrada.</small>}
    {rest.length > limit && <button type="button" className="rp-more" onClick={() => setLimit(limit + 12)}>Mostrar mais ({rest.length - limit})</button>}
  </div>;
}

export function ReportFilterFields({ initial, items, mode, catalog, onClose, onApply }: {
  initial: ReportQuery; items: ReportItem[]; mode: ReportMode; catalog: ReturnType<typeof filterOptions>;
  onClose: () => void; onApply: (q: ReportQuery) => void;
}) {
  const [query, setQuery] = useState(initial);
  const [open, setOpen] = useState(0);
  const error = reportError(query);
  const update: Update = (change) => setQuery((q) => ({ ...q, ...change }));
  const count = useMemo(() => {
    if (reportError(query)) return 0;
    return new Set(filterItems(items, query).matches.map((i) => i[mode]).filter(Boolean)).size;
  }, [query, items, mode]);
  const species = query.picks.species || [];
  const optionsFor = (key: Facet) => key !== "breed" || !species.length ? catalog.options[key]
    : catalog.options.breed.filter((breed) => species.some((s) => catalog.breedSpecies.get(neighborhoodKey(breed))?.has(neighborhoodKey(s))));
  return <SidePanel label="Relatórios" title="Filtros" closeLabel="Fechar filtros" onClose={onClose}
    footer={<>
      <Button variant="outline" onClick={() => { setQuery(emptyReportQuery); setOpen(0); }}>Limpar</Button>
      <Button className="tw:flex-1" disabled={!!error} onClick={() => onApply(query)}>
        Gerar relatório <span aria-live="polite">({count})</span>
      </Button>
    </>}>
    <div className="rp-groups">
      {error && error.group !== open && <button type="button" className="rp-error" onClick={() => setOpen(error.group)}>{error.message}</button>}
      {groups.map(({ title, fields }, index) => {
        const active = open === index;
        const total = index === 0 ? Number(!!(query.start || query.end || query.reference !== "created"))
          : index === 1 ? identityKeys.filter((k) => query[k]).length
          : fields.reduce((n, k) => n + (query.picks[k]?.length || 0), 0);
        return <section key={title}>
          <button type="button" className="rp-group-title" aria-expanded={active}
            onClick={(e) => {
              const target = e.currentTarget;
              setOpen(active ? -1 : index);
              if (!active) requestAnimationFrame(() => target.scrollIntoView({ block: "nearest" }));
            }}>
            {title}{total > 0 && <span>{total}</span>}<ChevronDown size={16} aria-hidden />
          </button>
          {active && <div className="rp-fields">
            {index === 0 && <PeriodFields query={query} update={update} />}
            {index === 1 && identityKeys.map((key) => <label key={key}>{identifiers[key]}
              <input type="text" autoComplete="off" inputMode={key === "cpf" ? "numeric" : "text"} value={query[key]}
                placeholder={key === "cpf" ? "000.000.000-00" : key === "chip" ? "Código completo" : ""}
                onChange={(e) => update({ [key]: key === "cpf" ? formatCpf(e.target.value)
                  : key === "chip" ? normalizeChip(e.target.value) : e.target.value })} />
            </label>)}
            {fields.map((key) => <ReportChoices key={key} field={key} choices={optionsFor(key)} query={query} update={update} />)}
            {error?.group === index && <p role="alert" className="rp-error">{error.message}</p>}
          </div>}
        </section>;
      })}
    </div>
  </SidePanel>;
}
