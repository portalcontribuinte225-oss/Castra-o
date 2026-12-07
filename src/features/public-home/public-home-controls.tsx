import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, MapPin, Search } from "lucide-react";
import type { AnyRecord } from "../../types";
import { Button } from "../../components/button";
import { scheduleLocationAddress, scheduleSlotLabel } from "../../../shared/schedule-contract.js";

export function MunicipalitySelectorChip({ municipalities, selectedMunicipalityId, onSelect, compact = false }: AnyRecord) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  useEffect(() => {
    if (popoverOpen) searchRef.current?.focus();
  }, [popoverOpen]);

  const selected = municipalities.find((m) => m.id === selectedMunicipalityId);
  const multiState = new Set(municipalities.map((m) => m.state).filter(Boolean)).size > 1;
  const q = search.trim().toLowerCase();
  const filtered = q
    ? municipalities.filter((m) =>
        m.name.toLowerCase().includes(q) || (m.state || "").toLowerCase().includes(q)
      )
    : municipalities;

  function open() {
    setSearch("");
    setPopoverOpen(true);
  }

  function close() {
    setPopoverOpen(false);
    triggerRef.current?.focus();
  }

  function pick(id) {
    onSelect(id);
    close();
    setSearch("");
  }

  return (
    <div className="tw:relative tw:inline-block" onKeyDown={(event) => {
      if (event.key === "Escape" && popoverOpen) {
        event.preventDefault();
        close();
      }
    }}>
      <button
        ref={triggerRef}
        type="button"
        className={`municipality-chip-btn${selected ? " selected" : ""}${compact ? " compact" : ""}`}
        aria-label={compact && selected ? "Trocar município" : undefined}
        aria-expanded={popoverOpen}
        aria-controls={popoverOpen ? popoverId : undefined}
        onClick={popoverOpen ? close : open}
      >
        {compact && selected ? (
          <><ChevronDown size={13} />trocar</>
        ) : (
          <><MapPin size={14} />{selected ? selected.name : "Município"}<ChevronDown size={13} /></>
        )}
      </button>
      {popoverOpen && (
        <>
          <div className="municipality-popover-backdrop" onClick={close} />
          <div className="municipality-popover" id={popoverId}>
            <div className="mun-search-box">
              <Search size={14} />
              <input
                ref={searchRef}
                type="text"
                aria-label="Buscar município"
                placeholder="Buscar município..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="mun-list">
              {filtered.length === 0 && (
                <p className="mun-empty" role="status">Nenhum resultado</p>
              )}
              {filtered.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.id === selectedMunicipalityId}
                  className={`mun-list-item${m.id === selectedMunicipalityId ? " active" : ""}`}
                  onClick={() => pick(m.id)}
                >
                  <span>{m.name}</span>
                  {multiState && <small>{m.state}</small>}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function CampaignBanner({ scheduleDay, onJoin }: AnyRecord) {
  if (!scheduleDay) return null;
  const time = scheduleSlotLabel(scheduleDay.offeredSlot) || scheduleDay.startTime || "";
  const address = scheduleLocationAddress(scheduleDay);
  return (
    <section className="mutirao-banner">
      <span className="mutirao-banner-tag">Mutirão</span>
      <div className="mutirao-banner-content">
        <strong className="mutirao-banner-title">
          Mutirão de castração {scheduleDay.locationName ? `em ${scheduleDay.locationName}` : ""}
        </strong>
        <div className="mutirao-banner-details">
          <span>{scheduleDay.date}{time ? ` às ${time}` : ""}</span>
          {address && (
            scheduleDay.addressUrl ? (
              <a href={scheduleDay.addressUrl} target="_blank" rel="noreferrer">{address}</a>
            ) : (
              <span>{address}</span>
            )
          )}
        </div>
      </div>
      <Button variant="custom" className="tw:shrink-0 tw:border-[#c2410c] tw:bg-transparent tw:font-semibold tw:text-[#c2410c] tw:hover:bg-[#c2410c] tw:hover:text-[#fff7ed] tw:max-[640px]:w-full" onClick={onJoin}>
        Quero participar
      </Button>
    </section>
  );
}
