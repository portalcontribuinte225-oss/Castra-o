import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { AttendanceAttachment, AttendanceCard, AttendanceDetails, AttendanceMessage, HiddenAttendance } from "./attendance-types";

const CHAT_REFRESH_MS = 5_000;
// The details (history, linked requests) refresh every few ticks of the chat.
const DETAILS_EVERY_TICKS = 3;

const byTime = (first: AttendanceMessage, second: AttendanceMessage) =>
  (first.occurredAt || "").localeCompare(second.occurredAt || "") || first.id.localeCompare(second.id);

// The history after new pages: one copy of each message, the newest copy winning (its delivery status may have advanced).
export function mergeMessages(current: AttendanceMessage[], incoming: AttendanceMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(byTime);
}

function failureText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

// The open attendance: its details and the history of the contact, older pages on demand, a quiet refresh while the screen is
// visible, and the messages the person responsible sends. Opening one's own attendance marks it read.
export function useAttendanceChat(municipalityId: string, attendanceId: string, onCardChange: (card: AttendanceCard | HiddenAttendance) => void) {
  const [details, setDetails] = useState<AttendanceDetails | null>(null);
  const [messages, setMessages] = useState<AttendanceMessage[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(attendanceId);
  current.current = attendanceId;
  const ticks = useRef(0);
  const marking = useRef(false);

  const markRead = useCallback(async (opened: AttendanceDetails) => {
    if (!opened.can.reply || opened.unreadCount === 0 || marking.current) return;
    marking.current = true;
    try {
      const { card } = await api.runWhatsappAttendanceAction(municipalityId, opened.id, "read");
      if (current.current !== opened.id) return;
      onCardChange(card);
      setDetails((value) => (value && value.id === opened.id ? { ...value, unreadCount: 0 } : value));
    } catch {
      // The next refresh tries again.
    } finally {
      marking.current = false;
    }
  }, [municipalityId, onCardChange]);

  const loadDetails = useCallback(async () => {
    const id = attendanceId;
    const fresh = await api.getWhatsappAttendance(municipalityId, id);
    if (current.current !== id) return;
    setDetails(fresh);
    void markRead(fresh);
  }, [attendanceId, municipalityId, markRead]);

  const loadLatest = useCallback(async () => {
    const id = attendanceId;
    const page = await api.listWhatsappAttendanceMessages(municipalityId, id);
    if (current.current !== id) return null;
    setMessages((value) => mergeMessages(value, page.items));
    return page;
  }, [attendanceId, municipalityId]);

  useEffect(() => {
    setDetails(null);
    setMessages([]);
    setOlderCursor(null);
    setError("");
    setLoading(true);
    ticks.current = 0;
    const id = attendanceId;
    Promise.all([loadDetails(), loadLatest()])
      .then(([, page]) => { if (page && current.current === id) setOlderCursor(page.olderCursor); })
      .catch((reason) => { if (current.current === id) setError(failureText(reason, "Não foi possível abrir o atendimento.")); })
      .finally(() => { if (current.current === id) setLoading(false); });
  }, [attendanceId, loadDetails, loadLatest]);

  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      ticks.current += 1;
      void loadLatest().catch(() => {});
      if (ticks.current % DETAILS_EVERY_TICKS === 0) void loadDetails().catch(() => {});
    };
    const interval = window.setInterval(refresh, CHAT_REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [loadDetails, loadLatest]);

  async function loadOlder() {
    if (!olderCursor || loadingOlder) return;
    const id = attendanceId;
    setLoadingOlder(true);
    try {
      const page = await api.listWhatsappAttendanceMessages(municipalityId, id, olderCursor);
      if (current.current !== id) return;
      setMessages((value) => mergeMessages(value, page.items));
      setOlderCursor(page.olderCursor);
    } catch {
      setError("Não foi possível carregar as mensagens anteriores.");
    } finally {
      setLoadingOlder(false);
    }
  }

  // Each send answers the message as it is now (sent, or failed and ready to go again); a refusal is told as it came.
  async function deliver(send: () => Promise<AttendanceMessage>) {
    const message = await send();
    setMessages((value) => mergeMessages(value, [message]));
    return message;
  }

  return {
    details, messages, loading, loadingOlder, error, hasOlder: Boolean(olderCursor), loadOlder,
    refreshDetails: () => loadDetails().catch(() => {}),
    sendText: (text: string, attachment?: AttendanceAttachment) =>
      deliver(() => api.sendWhatsappAttendanceMessage(municipalityId, attendanceId, { text, ...(attachment ? { attachment } : {}) })),
    retry: (messageId: string) => deliver(() => api.retryWhatsappAttendanceMessage(municipalityId, attendanceId, messageId)),
    sendResumeTemplate: () => deliver(() => api.sendWhatsappAttendanceResumeTemplate(municipalityId, attendanceId)),
  };
}
