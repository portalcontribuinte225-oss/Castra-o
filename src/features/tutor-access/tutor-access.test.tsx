import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuthAudience, validateNewPassword } from "../../../shared/auth-contract.js";
import { DocumentReviewStatus } from "../../../shared/document-reuse-contract.js";
import { SessionBoundary } from "./session-boundary";
import { readSubmittedRequest, stripEphemeralCredentials, stripMunicipalityBootstrap } from "./submission-envelope";
import { validateTutorName } from "../../../shared/tutor-identity-contract.js";
import { AuthEntry } from "./auth-entry";
import type { SessionUser } from "./auth-types";
import { challengeWindow } from "./use-auth-challenge-clock";
import { TutorRequestDocuments } from "./tutor-request-documents";

const user: SessionUser = { id: "tutor-a", name: "Ana", role: AuthAudience.TUTOR, municipalityId: "municipality-a", mustChangePassword: false };
const baseSession = { user: null, ready: true, error: "", accept: vi.fn(), logout: vi.fn(), retry: vi.fn() };

it("offers a correction for a rejected attachment and presents the new version as waiting for review", () => {
  const props = { requestId: "pedido", canReplace: true, onReplaced: vi.fn() };
  const document = { attachmentId: "original", documentName: "Identidade", status: DocumentReviewStatus.REJECTED };
  const rejected = renderToStaticMarkup(<TutorRequestDocuments {...props} documents={[document]} />);
  expect(rejected).toContain('aria-label="Enviar documento corrigido · Identidade"');
  const pending = { ...document, attachmentId: "corrigido", status: DocumentReviewStatus.ATTACHED };
  const reuploaded = renderToStaticMarkup(<TutorRequestDocuments {...props} documents={[pending]} />);
  expect(reuploaded).toContain("Pendente de análise");
  expect(reuploaded).not.toContain("Enviar documento corrigido");
  const closed = renderToStaticMarkup(<TutorRequestDocuments {...props} canReplace={false} documents={[document]} />);
  expect(closed).not.toContain("Enviar documento corrigido");
});

describe("session boundaries", () => {
  it("does not mount any workspace before server session validation finishes", () => {
    const workspace = vi.fn(() => <p>Administrative data</p>);
    const tutor = vi.fn(() => <p>Private tutor data</p>);
    const html = renderToStaticMarkup(<SessionBoundary session={{ ...baseSession, user, ready: false }} renderWorkspace={workspace} renderTutor={tutor} />);
    expect(workspace).not.toHaveBeenCalled(); expect(tutor).not.toHaveBeenCalled();
    expect(html).toContain("Validando sua sessão");
  });

  it("keeps both tutor and staff data outside a mandatory password-change session", () => {
    for (const role of [AuthAudience.TUTOR, "admin_municipal"]) {
      const workspace = vi.fn(() => <p>Administrative data</p>);
      const tutor = vi.fn(() => <p>Private tutor data</p>);
      const html = renderToStaticMarkup(<SessionBoundary session={{ ...baseSession, user: { ...user, role, mustChangePassword: true } }} renderWorkspace={workspace} renderTutor={tutor} />);
      expect(html).toContain("Crie sua senha");
      expect(workspace).not.toHaveBeenCalled(); expect(tutor).not.toHaveBeenCalled();
    }
  });

  it("routes a full tutor session exclusively to its own area", () => {
    const workspace = vi.fn(() => <p>Administrative data</p>);
    const tutor = vi.fn(() => <p>Minhas solicitações</p>);
    renderToStaticMarkup(<SessionBoundary session={{ ...baseSession, user }} renderWorkspace={workspace} renderTutor={tutor} />);
    expect(workspace).not.toHaveBeenCalled(); expect(tutor).toHaveBeenCalledWith(user);
  });

  it("keeps staff login available and gives a safe bootstrap retry state", () => {
    const workspace = vi.fn(() => <p>Workspace</p>);
    const tutor = vi.fn(() => null);
    renderToStaticMarkup(<SessionBoundary session={{ ...baseSession, user: { ...user, role: "analista" } }} renderWorkspace={workspace} renderTutor={tutor} />);
    expect(workspace).toHaveBeenCalled(); expect(tutor).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(<SessionBoundary session={{ ...baseSession, ready: false, error: "offline" }} renderWorkspace={workspace} renderTutor={tutor} />);
    expect(html).toContain("Tentar novamente"); expect(html).toContain("Sair");
  });
});

describe("credential isolation", () => {
  it("keeps any credential outside the request used by global state and PDFs", () => {
    const request = readSubmittedRequest({ request: { id: "request-a", temporaryPassword: "unexpected-secret", credential: { temporaryPassword: "secret" } } });
    expect(request).toEqual({ id: "request-a" });
    expect(JSON.stringify(request)).not.toContain("secret");
    expect(stripEphemeralCredentials({ id: "access-a", credential: { temporaryPassword: "secret" }, temporary_password: "secret", password: "secret" })).toEqual({ id: "access-a" });
    expect(() => readSubmittedRequest({ request: null as unknown as Record<string, unknown> })).toThrow("Resposta de solicitação inválida");
  });

  it("removes municipality-bootstrap credentials before a failed-refresh fallback stores the row", () => {
    const row = stripMunicipalityBootstrap({ id: "municipality-a", name: "Município A", active: true, defaultUser: { email: "admin@example.com", temporaryPassword: "bootstrap-secret" }, credential: { temporaryPassword: "bootstrap-secret" }, defaultSector: { id: "sector-a" } });
    expect(row).toEqual({ id: "municipality-a", name: "Município A", active: true });
    expect(JSON.stringify(row)).not.toContain("bootstrap-secret");
  });
});

describe("tutor entry and validation", () => {
  it("accepts CPF in the inherited tutor context without audience or municipality selectors", () => {
    const html = renderToStaticMarkup(<AuthEntry audience={AuthAudience.TUTOR} municipalityId="municipality-a" onLogin={() => {}} onClose={() => {}} />);
    expect(html).toContain("CPF ou e-mail"); expect(html).toContain("Entrar como tutor");
    expect(html).toContain('type="text"'); expect(html).toContain("use seu CPF");
    expect(html.match(/data-ui-input/g)).toHaveLength(2);
    expect(html).toMatch(/<button\b(?=[^>]*type="button")(?=[^>]*aria-label="Fechar acesso")(?=[^>]*data-ui-icon-button)[^>]*><svg\b/);
    expect(html).not.toContain("<select"); expect(html).not.toContain('type="radio"');
  });

  it("preserves global staff entry without a municipality and blocks missing tutor context", () => {
    const staff = renderToStaticMarkup(<AuthEntry audience={AuthAudience.STAFF} municipalityId="" onLogin={() => {}} onClose={() => {}} />);
    expect(staff).toContain("Entrar como equipe"); expect(staff).toContain("E-mail da equipe"); expect(staff).not.toContain("CPF ou e-mail");
    const tutor = renderToStaticMarkup(<AuthEntry audience={AuthAudience.TUTOR} municipalityId="" onLogin={() => {}} onClose={() => {}} />);
    expect(tutor).toContain("Selecione o município na página"); expect(tutor).not.toContain("<form");
  });

  it("labels the staff credentials and keeps the close and password controls separate from submission", () => {
    const html = renderToStaticMarkup(<AuthEntry audience={AuthAudience.STAFF} municipalityId="" onLogin={() => {}} onClose={() => {}} />);
    const email = html.match(/<label\b[^>]*><span\b[^>]*>E-mail da equipe<\/span>(<input\b[^>]*>)/)?.[1];
    const passwordLabel = html.match(/<label for="([^"]+)">Senha<\/label>/)?.[1];
    const password = html.match(/<input\b[^>]*type="password"[^>]*>/)?.[0];
    const submit = html.match(/<button\b[^>]*>Entrar<\/button>/)?.[0];

    expect(email).toContain('type="email"');
    expect(email).toMatch(/autocomplete="username"/i);
    expect(passwordLabel).toBeDefined();
    expect(password).toContain(`id="${passwordLabel}"`);
    expect(password).toMatch(/autocomplete="current-password"/i);
    expect(submit).toContain('type="submit"');
    expect(submit).toContain("disabled");
    expect(html).toMatch(/<button\b(?=[^>]*type="button")(?=[^>]*aria-label="Fechar acesso")(?=[^>]*data-ui-icon-button)[^>]*><svg\b/);
    expect(html).toMatch(/<button\b(?=[^>]*type="button")(?=[^>]*aria-label="Mostrar senha")(?=[^>]*data-ui-icon-button)[^>]*>/);
    expect(html).toMatch(/<button\b[^>]*type="button"[^>]*>Esqueceu a senha\?<\/button>/);
  });

  it("enforces names and password length without artificial composition", () => {
    expect(validateTutorName(" ")).not.toBe(""); expect(validateTutorName("A")).not.toBe("");
    expect(validateTutorName("Ana Maria")).toBe(""); expect(validateTutorName("x".repeat(161))).not.toBe("");
    expect(validateNewPassword("senha com espaços longa")).toBe("");
    expect(validateNewPassword("curta")).not.toBe("");
    for (const password of ["abcdef", "123456", "a b!? "]) expect(validateNewPassword(password)).toBe("");
    expect(validateNewPassword("😀".repeat(19))).not.toBe("");
  });

  it("respects challenge expiry and resend cooldown using elapsed time", () => {
    const challenge = { challengeId: "opaque-id", expiresIn: 600, retryAfter: 60 };
    expect(challengeWindow(challenge, 1000, 61000)).toEqual({ expiresIn: 540, retryIn: 0 });
    expect(challengeWindow(challenge, 1000, 602000)).toEqual({ expiresIn: 0, retryIn: 0 });
    expect(challengeWindow(null, 1000, 1000)).toEqual({ expiresIn: 0, retryIn: 0 });
  });
  it("exposes first access and recovery at the citizen entrance", () => {
    const html = renderToStaticMarkup(<AuthEntry audience={AuthAudience.TUTOR} municipalityId="municipality-a"
      allowFirstAccess onLogin={() => {}} onClose={() => {}} />);
    expect(html).toContain("Acessar minha área");
    expect(html).toContain("Primeiro acesso");
    expect(html).toContain("Esqueci minha senha");
  });

  it("prefills the CPF in the tutor login opened from tracking", () => {
    const html = renderToStaticMarkup(<AuthEntry audience={AuthAudience.TUTOR} municipalityId="municipality-a"
      allowFirstAccess initialCpf="52998224725" onLogin={() => {}} onClose={() => {}} />);
    expect(html).toMatch(/<input\b(?=[^>]*autocomplete="username")(?=[^>]*value="529\.982\.247-25")/i);
  });
});
