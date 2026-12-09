import { useState } from "react";
import type { AnyRecord } from "../../types";
import { textToCriteriaList } from "../../domain";
import { ConfigRow, ConfigSectionHeader, ConfigStatusFilter, configTextareaStyle, EmptyState } from "../../components/ui";
import { Card } from "../../components/card";

const documentCriteriaVariants = {
  required: { label: "Obrigatórios", accent: "green" },
  rejection: { label: "Recusa", accent: "red" },
} as const;

export function DocumentCriteriaColumn({ variant, value, onChange, placeholder }: AnyRecord) {
  const { label, accent } = documentCriteriaVariants[variant as keyof typeof documentCriteriaVariants];
  const count = textToCriteriaList(value).length;
  return (
    <Card as="section" className={`document-criteria-column document-criteria-column--${accent}`}>
      <header className="document-criteria-column-header">
        <span>{label}</span>
        <span className="document-criteria-count">{count}</span>
      </header>
      <textarea
        data-ui-input=""
        className={`${configTextareaStyle} tw:min-h-0 tw:flex-1 tw:resize-none`}
        aria-label={label}
        value={value}
        placeholder={placeholder || "Um crit\u00e9rio por linha\u2026"}
        onChange={(event) => onChange(event.target.value)}
      />
    </Card>
  );
}

export function DocumentConfidenceSlider({ value, onChange }: AnyRecord) {
  const [isAdjusting, setIsAdjusting] = useState(false);
  const bubblePosition = `clamp(20px, ${value}%, calc(100% - 20px))`;

  return (
    <div className={`document-confidence-slider${isAdjusting ? " is-adjusting" : ""}`}>
      <div className="document-confidence-track-row">
        <div className="document-confidence-track-wrap">
          <span className="document-confidence-value-bubble" style={{ left: bubblePosition }}>{value}%</span>
          <div className="document-confidence-track">
            <div className="document-confidence-fill" style={{ width: `${value}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={value}
            onChange={(event) => onChange(Number(event.target.value))}
            onFocus={() => setIsAdjusting(true)}
            onBlur={() => setIsAdjusting(false)}
            onPointerDown={() => setIsAdjusting(true)}
            onPointerUp={() => setIsAdjusting(false)}
            onPointerCancel={() => setIsAdjusting(false)}
            className="document-confidence-range"
            aria-label="Percentual m\u00ednimo"
          />
        </div>
        <span className="document-confidence-static-value">{value}%</span>
      </div>
      <p>Abaixo deste valor, o documento \u00e9 enviado para revis\u00e3o manual em vez de decidido automaticamente.</p>
    </div>
  );
}

export function SimpleConfigList({ title, items, allItems = items, filterValue = "active", onFilterChange, onCreate, onEdit }: AnyRecord) {
  return (
    <Card className="config-panel wide">
      <ConfigSectionHeader title={title} createLabel="Criar item" onCreate={onCreate}>
        {onFilterChange && (
          <ConfigStatusFilter
            value={filterValue}
            onChange={onFilterChange}
            activeCount={allItems.filter((item) => item.active !== false).length}
            inactiveCount={allItems.filter((item) => item.active === false).length}
          />
        )}
      </ConfigSectionHeader>
      <div className="config-editor-grid">
        {items.length === 0 && (
          <EmptyState title={`Nenhum item ${filterValue === "active" ? "ativo" : "desativado"}`} text="Use o botão de criação para cadastrar novos itens nesta seção." />
        )}
        {items.map((item, index) => (
          <ConfigRow key={item.id} onClick={() => onEdit?.(item)}>
            <span className="config-list-index">{index + 1}</span>
            <span className="config-list-main">
              <strong>{item.name || "Item sem nome"}</strong>
            </span>
            <small className={item.active === false ? "schedule-status inactive" : "schedule-status active"}>
              {item.active === false ? "Inativo" : "Ativo"}
            </small>
          </ConfigRow>
        ))}
      </div>
    </Card>
  );
}

export function DocumentButtonPicker({ documents, selectedDocuments, onToggle }: AnyRecord) {
  return (
    <div className="document-button-field">
      <span>Documentos vinculados</span>
      <div className="document-button-grid">
        {documents.map((document) => {
          const selected = selectedDocuments.some((item) => item.id === document.id);
          return (
            <Card
              as="button"
              aria-pressed={selected}
              className="tw:min-h-10 tw:max-w-full tw:px-3 tw:py-2 tw:text-left tw:text-sm tw:font-medium tw:text-ui-text tw:hover:border-ui-accent tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent tw:aria-pressed:text-ui-accent-strong"
              key={document.id}
              onClick={() => onToggle(document)}
            >
              {document.name || "Documento sem nome"}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
