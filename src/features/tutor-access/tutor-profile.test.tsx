import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TutorProfile } from "./auth-types";
import { TutorProfileDialog } from "./tutor-profile";
import { useTutorProfile } from "./use-tutor-profile";

vi.mock("./use-tutor-profile", () => ({ useTutorProfile: vi.fn() }));

const profile: TutorProfile = {
  id: "tutor-a", municipalityId: "town-a", version: 0, name: "Maria Silva", cpf: "52998224725",
  email: "maria@example.test", phone: "", emailVerified: false, phoneVerified: false,
  address: "Rua Nova, 25, apto 2", neighborhood: "Centro", city: "Cidade", state: "SC", cep: "88800000",
};

function view(overrides: Partial<ReturnType<typeof useTutorProfile>> = {}) {
  vi.mocked(useTutorProfile).mockReturnValue({
    profile, loading: false, saving: false, error: "", conflict: false, challenge: null,
    saveDetails: vi.fn(), requestCode: vi.fn(), confirm: vi.fn(), cancel: vi.fn(), retry: vi.fn(), ...overrides,
  });
  return renderToStaticMarkup(<TutorProfileDialog returnFocus={{} as HTMLButtonElement} onClose={vi.fn()} onProfileChanged={vi.fn()} onPasswordChanged={vi.fn()} />);
}

describe("Meu perfil dialog", () => {
  it("shows the shared fields, locks the CPF and offers contact and password actions inside the dialog", () => {
    const markup = view();
    expect(markup).toMatch(/<section[^>]*role="dialog" aria-modal="true"[^>]*>[\s\S]*Meu perfil/);
    expect(markup).toMatch(/>CPF<\/span><input(?=[^>]*readonly="")(?=[^>]*value="529\.982\.247-25")/);
    expect(markup).toMatch(/Endereço completo<\/span><input[^>]*value="Rua Nova, 25, apto 2"/);
    for (const action of ["Editar dados", "Confirmar ou alterar e-mail", "Adicionar telefone", "Alterar senha"]) expect(markup).toContain(action);
    expect(markup).not.toMatch(/>Número<\/span>|Microchip|<select/);
  });

  it("keeps loading and retry states inside the same dialog", () => {
    expect(view({ profile: null, loading: true })).toContain("Carregando seu perfil");
    const failed = view({ profile: null, error: "Não foi possível carregar seu perfil." });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Tentar novamente");
    expect(failed).not.toContain("Editar dados");
  });
});
