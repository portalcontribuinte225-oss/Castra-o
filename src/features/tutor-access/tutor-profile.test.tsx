import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TutorProfile } from "./auth-types";
import { TutorProfileDialog } from "./tutor-profile";
import { useTutorProfile } from "./use-tutor-profile";

vi.mock("./use-tutor-profile", () => ({ useTutorProfile: vi.fn() }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: vi.fn(react.useState) };
});

const profile: TutorProfile = {
  id: "tutor-a", municipalityId: "town-a", version: 0, name: "Maria Silva", cpf: "52998224725",
  email: "maria@example.test", phone: "", emailVerified: false, phoneVerified: false,
  address: "Rua Nova, 25, apto 2", neighborhood: "Centro", city: "Cidade", state: "SC", cep: "88800000",
};

function view(overrides: Partial<ReturnType<typeof useTutorProfile>> = {}) {
  vi.mocked(useTutorProfile).mockReturnValue({
    profile, loading: false, saving: false, error: "", conflict: false,
    saveDetails: vi.fn(), clearSaveError: vi.fn(), retry: vi.fn(), ...overrides,
  });
  return renderToStaticMarkup(<TutorProfileDialog returnFocus={{} as HTMLButtonElement} onClose={vi.fn()} onSaved={vi.fn()} />);
}

describe("Meu perfil dialog", () => {
  it("shows one edit action and both optional password fields inside the profile form", () => {
    const markup = view();
    expect(markup).toMatch(/<section[^>]*role="dialog" aria-modal="true"[^>]*>[\s\S]*Meu perfil/);
    expect(markup).toMatch(/>CPF<\/span><input(?=[^>]*readonly="")(?=[^>]*value="529\.982\.247-25")/);
    expect(markup).toMatch(/Endereço completo<\/span><input[^>]*value="Rua Nova, 25, apto 2"/);
    expect(markup).toContain("Editar dados");
    expect(markup).toContain("Alterar senha (opcional)");
    expect(markup.match(/<form(?:\s|>)/g)).toHaveLength(1);
    expect(markup.match(/type="password"/g)).toHaveLength(2);
    expect(markup).not.toMatch(/Confirmar ou alterar e-mail|Adicionar telefone|Senha atual|Enviar código|>Número<\/span>|Microchip|<select/);
  });

  it("opens both contact fields for editing and offers one save action", () => {
    vi.mocked(useState).mockReturnValueOnce([{ ...profile, cpf: "529.982.247-25", email: "new@example.test", password: "", confirmPassword: "" }, vi.fn()]);
    const markup = view();
    expect(markup.match(/readonly=""/g)).toHaveLength(1);
    expect(markup).toMatch(/>CPF<\/span><input(?=[^>]*readonly="")/);
    expect(markup).toMatch(/>E-mail<\/span><input(?=[^>]*value="new@example.test")/);
    expect(markup).toMatch(/<button(?=[^>]*type="submit")(?![^>]*disabled)[^>]*>.*Salvar alterações/);
    expect(markup).toContain("Cancelar");
    expect(markup).not.toContain("Editar dados");
  });

  it("blocks the same save action until the new passwords match", () => {
    vi.mocked(useState).mockReturnValueOnce([{ ...profile, password: "senha nova", confirmPassword: "outra senha" }, vi.fn()]);
    const markup = view();
    expect(markup).toContain("As senhas não conferem.");
    expect(markup).toMatch(/<button(?=[^>]*type="submit")(?=[^>]*disabled="")[^>]*>.*Salvar alterações/);
  });

  it("keeps loading and retry states inside the same dialog", () => {
    expect(view({ profile: null, loading: true })).toContain("Carregando seu perfil");
    const failed = view({ profile: null, error: "Não foi possível carregar seu perfil." });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Tentar novamente");
    expect(failed).not.toContain("Editar dados");
  });
});
