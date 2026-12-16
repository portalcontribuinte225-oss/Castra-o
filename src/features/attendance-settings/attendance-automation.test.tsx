import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AttendanceNotice, defaultInactivity, noticeKeys, readMessages } from "../../../shared/attendance-automation-contract.js";
import { defaultHours } from "../../../shared/attendance-hours-contract.js";
import { AttendanceSettingsView } from "./attendance-settings-view";
import { HoursSettings } from "./hours-settings";
import { InactivitySettings } from "./inactivity-settings";
import { NoticeSettings } from "./notice-settings";
import type { SectionProps } from "./attendance-settings-types";

function properties(): SectionProps {
  return {
    busy: false, save: async () => true,
    settings: { hours: defaultHours(), inactivity: { ...defaultInactivity }, messages: readMessages({}) as SectionProps["settings"]["messages"], templates: [], menu: [], sectors: [] },
  };
}

describe("Central de Atendimento", () => {
  it("presents the four sections in order and shows loading", () => {
    const html = renderToStaticMarkup(<AttendanceSettingsView municipalityId="city" />);
    expect(html).toMatch(/Menu.*Horários.*Mensagens automáticas.*Inatividade.*Carregando/);
  });

  it("offers individual controls for all messages and only supported variables in the editor", () => {
    const props = properties();
    const render = (key: typeof noticeKeys[number] | null) => renderToStaticMarkup(<NoticeSettings {...props} editing={key} onEdit={() => {}} />);
    expect(render(null).match(/aria-label="Personalizar /g)).toHaveLength(12);
    const welcome = render(AttendanceNotice.WELCOME);
    expect(welcome).toContain("São José");
    expect(welcome).not.toContain("{{protocolo}}");
    const warning = render(AttendanceNotice.WARNING);
    expect(warning).toContain("30 minutos");
    expect(warning).toContain("Modelo aprovado");
    expect(warning).toContain("Restaurar texto padrão");
  });

  it("shows the calendar, disabled submit during a save and the eight timeout controls", () => {
    const props = properties();
    const hours = renderToStaticMarkup(<HoursSettings {...props} busy />);
    expect(hours).toContain("Nenhum feriado");
    expect(hours).toContain("Replicar horários de Segunda-feira");
    expect(hours).toContain("Salvando");
    props.settings.messages.warning.enabled = false;
    const timer = renderToStaticMarkup(<InactivitySettings {...props} />);
    expect(timer.match(/type="checkbox"/g)).toHaveLength(6);
    expect(timer.match(/type="number"/g)).toHaveLength(2);
    expect(timer).toContain('value="240"');
    expect(timer).toContain("horas corridas");
  });
});
