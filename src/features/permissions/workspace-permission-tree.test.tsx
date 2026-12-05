import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { WorkspacePermissionTree } from "./workspace-permission-tree";

test("the permission editor starts with the menu and collapses its descendants", () => {
  const group = { allowedMenuItems: [WorkspaceMenu.ANIMALS, WorkspaceMenu.SETTINGS] };
  const html = renderToStaticMarkup(<WorkspacePermissionTree group={group} onToggle={() => {}} />);
  expect(html).toMatch(/checked=""\/>Registro de animais/);
  expect(html).toContain('aria-label="Expandir Configurações"');
  expect(html).toContain('aria-label="Expandir Solicitações"');
  expect(html).toContain('aria-label="Expandir Central de Atendimento"');
  expect(html).not.toContain("Aprovar dosagens");
  expect(html).not.toContain("Registrar atendimento clínico");
});
