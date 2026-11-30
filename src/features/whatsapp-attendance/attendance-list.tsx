import { Search } from "lucide-react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { AttendanceCard } from "./attendance-card";
import type { CardAction } from "./attendance-card";
import { AttendanceFilters } from "./attendance-filters";
import type { AttendanceCard as Card } from "./attendance-types";
import type { useAttendanceDesk } from "./use-attendance-desk";

interface AttendanceListProps {
  desk: ReturnType<typeof useAttendanceDesk>;
  selectedId: string;
  busyId: string;
  onOpen: (card: Card) => void;
  onAction: (action: CardAction, card: Card) => void;
}

// The left region: search, the two filters right under it, and the queue with its own scroll.
export function AttendanceList({ desk, selectedId, busyId, onOpen, onAction }: AttendanceListProps) {
  const { filters, setFilters, items, meta, loading, loadingMore, error, hasMore } = desk;
  const filtered = Boolean(filters.statuses.length || filters.unread || filters.assignees.length || filters.search.trim());
  return (
    <section className="attendance-region attendance-list" aria-label="Atendimentos">
      <div className="tw:grid tw:gap-2 tw:border-b tw:border-solid tw:border-card-border tw:p-3">
        <label className="tw:relative tw:block">
          <Search size={16} aria-hidden="true" className="tw:pointer-events-none tw:absolute tw:left-3 tw:top-1/2 tw:-translate-y-1/2 tw:text-ui-muted" />
          <Input
            className="tw:h-10 tw:pl-9"
            type="search"
            aria-label="Buscar por nome, telefone ou protocolo"
            placeholder="Nome, telefone ou protocolo"
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          />
        </label>
        <AttendanceFilters filters={filters} counts={meta?.counts ?? null} people={meta?.assignees ?? []} onChange={setFilters} />
      </div>
      <div className="attendance-scroll tw:grid tw:content-start tw:gap-2 tw:p-2" aria-busy={loading}>
        {meta && !meta.whatsappReady && (
          <p className="form-hint tw:rounded-[var(--ui-radius-md)] tw:bg-card-page tw:p-3" role="status">
            O WhatsApp do município ainda não está configurado. As conversas aparecem aqui depois da configuração.
          </p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading && !items.length && <p className="form-hint tw:p-3" role="status">Carregando atendimentos...</p>}
        {!loading && !items.length && !error && (
          <p className="form-hint tw:p-3" role="status">{filtered ? "Nenhum atendimento com esses filtros." : "Nenhum atendimento por enquanto."}</p>
        )}
        {items.map((card) => (
          <AttendanceCard key={card.id} card={card} selected={card.id === selectedId} busy={card.id === busyId} onOpen={onOpen} onAction={onAction} />
        ))}
        {hasMore && (
          <Button variant="outline" className="tw:justify-self-center" disabled={loadingMore} onClick={() => void desk.loadMore()}>
            {loadingMore ? "Carregando..." : "Mostrar mais"}
          </Button>
        )}
      </div>
    </section>
  );
}
