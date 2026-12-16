import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffNotificationType } from "../../../shared/staff-notifications-contract.js";
import { api } from "../../api";
import { StaffNotificationPanel } from "./staff-notification-bell";
import type { StaffNotification } from "./staff-notification-types";

const callbacks = { close: () => {}, openNotification: () => {}, reload: () => {}, loadMore: () => {}, markAllRead: () => {}, markingAll: false };
const emptyPanel = { items: [], unreadCount: 0, nextCursor: null, loading: false, openingId: "", error: "", returnFocus: null, ...callbacks };

describe("notification center", () => {
  it("shows the scoped results as actionable alerts and distinguishes unread items", () => {
    const created: StaffNotification = {
      id: "12", requestId: "request-a", municipalityId: "city-a", protocol: "001/2026",
      type: StaffNotificationType.REQUEST_CREATED, createdAt: "2026-11-20T10:00:00Z", read: false,
    };
    const assigned = { ...created, id: "11", type: StaffNotificationType.REQUEST_ASSIGNED, read: true };
    const html = renderToStaticMarkup(<StaffNotificationPanel {...emptyPanel} items={[created, assigned]} unreadCount={1} nextCursor="11" />);
    expect(html).toContain('data-managed-dialog=""');
    expect(html).toMatch(/role="dialog" aria-modal="true" aria-labelledby="([^"]+)"[\s\S]*<h3[^>]*id="\1"[^>]*>Notificações<\/h3>/);
    expect(html).toMatch(/<button[^>]*aria-label="Fechar notificações"[^>]*data-ui-close-button=""/);
    expect(html).toContain("1 notificação não lida");
    expect(html).toContain("Nova solicitação");
    expect(html).toContain("Processo atribuído a você");
    expect(html).toContain("Protocolo 001/2026");
    expect(html).toMatch(/<time datetime="2026-11-20T10:00:00Z"/i);
    expect(html.match(/data-unread="true"/g)).toHaveLength(1);
    expect(html).toContain("Carregar mais");
    expect(html).toMatch(/<header[^>]*>[\s\S]*aria-label="Marcar todas como lidas"[\s\S]*aria-label="Fechar notificações"[\s\S]*<\/header>/);
    expect(html).not.toMatch(/<button[^>]+aria-label="Marcar todas como lidas"[^>]* disabled=/);
    expect(html).toContain('title="Marcar todas como lidas"');
  });

  it("prevents bulk reads while the panel is busy or already up to date", () => {
    const item: StaffNotification = {
      id: "80", requestId: "a", municipalityId: "city-a", protocol: "080/2026",
      type: StaffNotificationType.REQUEST_CREATED, createdAt: "2026-11-20T10:00:00Z", read: false,
    };
    for (const state of [{ loading: true }, { markingAll: true }, { openingId: "80" }, { unreadCount: 0 }]) {
      const html = renderToStaticMarkup(<StaffNotificationPanel {...emptyPanel} items={[item]} unreadCount={157} {...state} />);
      expect(html).toMatch(/<button[^>]+aria-label="Marcar todas como lidas"[^>]* disabled=/);
      if (state.markingAll) expect(html).toContain("Marcando como lidas...");
    }
  });

  it("offers loading, empty and error feedback", () => {
    expect(renderToStaticMarkup(<StaffNotificationPanel {...emptyPanel} loading />)).toContain("Carregando notificações...");
    expect(renderToStaticMarkup(<StaffNotificationPanel {...emptyPanel} />)).toContain("Nenhuma notificação.");
    const error = renderToStaticMarkup(<StaffNotificationPanel {...emptyPanel} error="Este processo está indisponível." />);
    expect(error).toContain('role="alert"');
    expect(error).toContain("Atualizar notificações");
  });
});

describe("notification API", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts a single scoped bulk read without losing precision on the latest ID", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "staff-session" });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ unreadCount: 1 })));
    vi.stubGlobal("fetch", fetch);
    const { signal } = new AbortController();
    const throughId = "9007199254740993";
    await expect(api.markAllStaffNotificationsRead(throughId, "city-a", { signal })).resolves.toEqual({ unreadCount: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toMatch(/\/notifications\/read-all\?municipalityId=city-a$/);
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: "POST", body: JSON.stringify({ throughId }), signal });
  });

  it("uses the scoped page and opens the authorized request by the alert ID", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "staff-session" });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], unreadCount: 1, nextCursor: null })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ request: { id: "outside-current-filter" }, unreadCount: 0 })));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();

    await expect(api.listStaffNotifications("city-a", "12", { signal: controller.signal })).resolves.toMatchObject({ unreadCount: 1 });
    await expect(api.openStaffNotification("51", "city-a", { signal: controller.signal })).resolves.toEqual({
      request: { id: "outside-current-filter" }, unreadCount: 0,
    });
    expect(fetch.mock.calls[0][0]).toMatch(/\/notifications\?municipalityId=city-a&cursor=12$/);
    expect(fetch.mock.calls[1][0]).toMatch(/\/notifications\/51\/read\?municipalityId=city-a$/);
    expect(fetch.mock.calls[1][1]).toMatchObject({
      method: "POST", headers: { Authorization: "Bearer staff-session" }, signal: controller.signal,
    });
  });
});
