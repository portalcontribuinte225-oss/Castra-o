import { AttendanceAssigneeFilter, AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import type { AttendancePerson, DeskCounts, DeskFilters } from "./attendance-types";

// "Somente não lidas" lives in the situation filter but combines with the situations instead of adding to them.
const UNREAD_OPTION = "unread";

const STATUS_OPTIONS = [
  { id: AttendanceStatus.WAITING, label: "Aguardando" },
  { id: AttendanceStatus.IN_PROGRESS, label: "Em atendimento" },
  { id: AttendanceStatus.AWAITING, label: "Aguardando cidadão" },
  { id: AttendanceStatus.CLOSED, label: "Encerrados" },
];

const summary = (label: string, count: number) => (count ? `${label} (${count})` : label);

interface AttendanceFiltersProps {
  filters: DeskFilters;
  counts: DeskCounts | null;
  people: AttendancePerson[];
  // The names of the current START options.
  tags: string[];
  onChange: (filters: DeskFilters) => void;
}

// The filters of the queue under the search: situation and person side by side, the tags below them. Nothing chosen means
// everything; each option counts attendances.
export function AttendanceFilters({ filters, counts, people, tags, onChange }: AttendanceFiltersProps) {
  const statusItems = [
    ...STATUS_OPTIONS.map(({ id, label }) => ({ id, label, detail: String(counts?.status[id] ?? 0) })),
    { id: UNREAD_OPTION, label: "Somente não lidas", detail: String(counts?.unread ?? 0), divided: true },
  ];
  const statusSelection = [...filters.statuses, ...(filters.unread ? [UNREAD_OPTION] : [])];
  const personItems = [
    { id: AttendanceAssigneeFilter.MINE, label: "Meus atendimentos", detail: String(counts?.assignee.mine ?? 0) },
    { id: AttendanceAssigneeFilter.NONE, label: "Sem responsável", detail: String(counts?.assignee.none ?? 0) },
    ...people.map(({ id, name }) => ({ id, label: name || "Sem nome", detail: String(counts?.assignee.people[id] ?? 0) })),
  ];
  const tagItems = tags.map((tag) => ({ id: tag, label: tag, detail: String(counts?.tag[tag] ?? 0) }));
  return (
    <div className="attendance-filters" role="group" aria-label="Filtrar atendimentos">
      <MultiSelectDropdown
        label="Situação"
        placeholder="Situação"
        summary={summary("Situação", statusSelection.length)}
        items={statusItems}
        selectedIds={statusSelection}
        emptyText="Nenhuma situação."
        onChange={(ids) => onChange({ ...filters, statuses: ids.filter((id) => id !== UNREAD_OPTION), unread: ids.includes(UNREAD_OPTION) })}
        onClear={() => onChange({ ...filters, statuses: [], unread: false })}
      />
      <MultiSelectDropdown
        label="Responsável"
        placeholder="Responsável"
        summary={summary("Responsável", filters.assignees.length)}
        items={personItems}
        selectedIds={filters.assignees}
        emptyText="Ninguém para filtrar."
        onChange={(ids) => onChange({ ...filters, assignees: ids })}
        onClear={() => onChange({ ...filters, assignees: [] })}
      />
      <div className="tw:col-span-full">
        <MultiSelectDropdown
          label="Etiqueta"
          placeholder="Etiqueta"
          summary={summary("Etiqueta", filters.tags.length)}
          items={tagItems}
          selectedIds={filters.tags}
          emptyText="Nenhuma etiqueta."
          onChange={(ids) => onChange({ ...filters, tags: ids })}
          onClear={() => onChange({ ...filters, tags: [] })}
        />
      </div>
    </div>
  );
}
