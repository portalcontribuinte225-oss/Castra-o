import { useId, useRef } from "react";
import { CalendarDays, Clock, MapPin } from "lucide-react";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { useModalFocus } from "../../components/modal-focus";
import type { AnyRecord } from "../../types";
import { getItemMunicipalityId } from "../../domain";
import { calendarDate, dateHeading, WEEKDAYS } from "./agenda-calendar";
import { agendaTimeRows, agendaVisitTone, occupancyLevel } from "./agenda-data";
import type { AgendaDay, AgendaVisit, OpenAgendaProcess } from "./agenda-data";
import type { AdoptionVisit } from "../adoption/adoption-visit-data";

const visitCardStyle = "tw:w-full tw:text-left tw:touch-manipulation tw:hover:border-ui-accent tw:hover:bg-card-page tw:focus-visible:outline-2 tw:focus-visible:-outline-offset-2 tw:focus-visible:outline-ui-accent";

interface VisitViewProps {
  onOpenProcess: OpenAgendaProcess;
  onOpenAdoption?: (visit: AdoptionVisit) => void;
  locations: ReadonlyMap<string, string>;
}

function placeLabel(location: string, municipalityId: string, locations: ReadonlyMap<string, string>) {
  return [location, locations.get(municipalityId)].filter(Boolean).join(" · ");
}

function EmptyAgenda({ text }: { text: string }) {
  return <div className="ag-empty"><CalendarDays size={28} strokeWidth={1.2} /><span>{text}</span></div>;
}

function VisitCard({ visit, onOpenProcess, onOpenAdoption, locations }: VisitViewProps & { visit: AgendaVisit }) {
  const { request, adoption, animalNames, typeLabels, time, label } = visit;
  const location = placeLabel(visit.location, adoption ? adoption.municipalityId : getItemMunicipalityId(request), locations);
  return <Card as="button" className={`ag-day-card ag-tone--${agendaVisitTone(visit)} tw:p-0 ${visitCardStyle}`}
    aria-haspopup="dialog" disabled={Boolean(adoption && !onOpenAdoption)}
    onClick={(event) => { if (adoption) onOpenAdoption?.(adoption); else onOpenProcess(request, event.currentTarget); }}>
    <span className="ag-day-card-accent" aria-hidden="true" />
    <span className="ag-day-card-body">
      <span className="ag-day-card-top">
        <span className="ag-day-card-name">{adoption ? adoption.animalName || "Animal" : request.tutor || "Tutor"}</span>
        <span className="ag-badge">{label}</span>
      </span>
      <span className="ag-day-card-meta">
        {animalNames.length > 0 && <span>{animalNames.join(", ")}</span>}
        <span>{typeLabels.join(", ")}</span>
        {location && <span className="ag-day-card-location"><MapPin size={11} />{location}</span>}
        {time && <span className="ag-day-card-time"><Clock size={11} />{time}</span>}
      </span>
    </span>
  </Card>;
}

function Capacity({ day, future, locations }: { day: AgendaDay; future: boolean; locations: ReadonlyMap<string, string> }) {
  if (!day.total) return null;
  const level = occupancyLevel(day.percent);
  return <div className="ag-day-bar">
    <div className="ag-day-occ">
      <div className={`ag-prog-lg is-${level}`} aria-hidden="true"><div className="ag-prog-fill" style={{ width: `${day.percent}%` }} /></div>
      <span className={`ag-occ-tag is-${level}`}>{day.occupied}/{day.total} vagas ocupadas{future && ` · ${day.available} livres`}</span>
    </div>
    {day.places.some((place) => place.locationName || locations.has(place.municipalityId)) && <ul className="ag-day-places" aria-label="Locais de atendimento">
      {day.places.map((place) => <li key={place.occurrenceKey}>
        <MapPin size={12} aria-hidden="true" />
        <span>{placeLabel(place.locationName, place.municipalityId, locations) || "Local não informado"}</span>
        {day.places.length > 1 && <small>{place.vacancies - place.remaining}/{place.vacancies} ocupadas</small>}
      </li>)}
    </ul>}
  </div>;
}

interface DayContentProps extends VisitViewProps {
  date: string;
  day: AgendaDay;
  today: string;
}

export function DayAgenda({ date, day, today, ...view }: DayContentProps) {
  const times = agendaTimeRows([day]);
  return <div className="ag-day">
    <Capacity day={day} future={date >= today} locations={view.locations} />
    <div className="ag-day-tl">
      {times.map((time) => <div key={time} className="ag-tl-row">
        <div className="ag-tl-hour">{time || "Sem horário"}</div>
        <div className="ag-tl-events">
          {day.visits.filter((visit) => visit.time === time).map((visit) => <VisitCard key={visit.id} visit={visit} {...view} />)}
        </div>
      </div>)}
      {!day.visits.length && <EmptyAgenda text="Nenhum agendamento para este dia." />}
    </div>
  </div>;
}

export function AgendaList({ visits, ...view }: VisitViewProps & { visits: AgendaVisit[] }) {
  const groups = new Map<string, AgendaVisit[]>();
  for (const visit of visits) {
    const group = groups.get(visit.date);
    if (group) group.push(visit);
    else groups.set(visit.date, [visit]);
  }
  if (!groups.size) return <EmptyAgenda text="Nenhum agendamento neste mês." />;
  return <div className="ag-list">
    {[...groups].map(([date, items]) => <div key={date} className="ag-list-group">
      <div className="ag-list-group-label">{WEEKDAYS[calendarDate(date).getDay()]}, {dateHeading(date)}</div>
      <div className="tw:grid tw:gap-2">
        {items.map((visit) => <VisitCard key={visit.id} visit={visit} {...view} />)}
      </div>
    </div>)}
  </div>;
}

interface DayDrawerProps extends DayContentProps {
  onClose: () => void;
  returnFocus: HTMLElement | null;
}

export function AgendaDayDrawer({ date, day, today, onClose, returnFocus, ...view }: DayDrawerProps) {
  const backdrop = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(backdrop, true, returnFocus);
  return <div ref={backdrop} data-managed-dialog="" className="tw:contents">
    <div className="ag-drawer-overlay" aria-hidden="true" onClick={onClose} />
    <aside className="ag-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="ag-drawer-head">
        <div className="ag-drawer-head-info">
          <span className="ag-drawer-kicker">{WEEKDAYS[calendarDate(date).getDay()]}</span>
          <h3 className="ag-drawer-date" id={titleId}>{dateHeading(date)}</h3>
        </div>
        <CloseButton aria-label="Fechar detalhes do dia" onClick={onClose} />
      </div>
      <Capacity day={day} future={date >= today} locations={view.locations} />
      <div className="ag-drawer-list">
        {day.visits.length ? day.visits.map((visit) => <VisitCard key={visit.id} visit={visit} {...view} />) : <EmptyAgenda text="Nenhum agendamento neste dia." />}
      </div>
    </aside>
  </div>;
}

export function municipalityLabels(municipalities: AnyRecord[]) {
  return new Map<string, string>(municipalities.length > 1 ? municipalities.map(({ id, name }) => [id, name]) : []);
}
