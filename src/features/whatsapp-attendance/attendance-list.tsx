import { Inbox, Link2Off, RefreshCw, Search } from "lucide-react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { AttendanceCard } from "./attendance-card";
import type { CardAction } from "./attendance-card";
import { AttendanceFilters } from "./attendance-filters";
import { AttendancePlaceholder } from "./attendance-placeholder";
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
  const filtered = Boolean(filters.statuses.length || filters.unread || filters.assignees.length || filters.tags.length || filters.search.trim());
  const disconnected = meta?.whatsappReady === false;
  return (
    <section className="attendance-region attendance-list" aria-label="Atendimentos">
      <header className="attendance-queue-header">
        <div className="attendance-queue-heading">
          <h2>Conversas</h2>
          {meta && !disconnected && <span className="attendance-queue-count" title="Atendimentos exibidos">{items.length}</span>}
          <button type="button" className="attendance-icon-button" aria-label="Atualizar fila" title="Atualizar fila"
            disabled={loading} onClick={() => void desk.refresh()}>
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
        <label className="attendance-search">
          <Search size={16} aria-hidden="true" className="tw:pointer-events-none tw:absolute tw:left-3 tw:top-1/2 tw:-translate-y-1/2 tw:text-ui-muted" />
          <Input
            type="search"
            aria-label="Buscar por nome, telefone ou protocolo"
            placeholder="Nome, telefone ou protocolo"
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          />
        </label>
        <AttendanceFilters filters={filters} counts={meta?.counts ?? null} people={meta?.assignees ?? []} tags={meta?.tagOptions ?? []} onChange={setFilters} />
      </header>
      <div className="attendance-scroll attendance-queue" aria-busy={loading}>
        {disconnected && items.length > 0 && <p className="form-hint tw:px-3" role="status">O WhatsApp deste município ainda não está configurado.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading && !items.length && <p className="form-hint tw:p-3" role="status">Carregando atendimentos...</p>}
        {!loading && !items.length && !error && (
          disconnected ? (
            <AttendancePlaceholder icon={Link2Off} title="WhatsApp ainda não configurado"
              description="A fila fica disponível após a configuração do WhatsApp do município." />
          ) : (
            <AttendancePlaceholder icon={Inbox} title={filtered ? "Nenhum atendimento encontrado" : "Fila vazia"}
              description={filtered ? "Ajuste a busca ou os filtros para encontrar conversas." : "Os chamados encaminhados para sua fila aparecem aqui."} />
          )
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
