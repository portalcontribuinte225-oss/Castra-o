import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WORKSPACE_PERMISSION_TREE, WorkspaceAction, WorkspaceConfig, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { WorkspacePermissionTree } from "./workspace-permission-tree";

test("the permission editor starts with the menu and collapses its descendants", () => {
  const group = { allowedMenuItems: [WorkspaceMenu.ANIMALS, WorkspaceMenu.SETTINGS] };
  const html = renderToStaticMarkup(<WorkspacePermissionTree group={group} onToggle={() => {}} />);
  expect(html).toMatch(/<input type="checkbox" data-ui-input="" checked=""\/><span>Registro de animais<\/span>/);
  expect(html).toContain('aria-label="Expandir Configurações"');
  expect(html).toContain('aria-label="Expandir Solicitações"');
  expect(html).toContain('aria-label="Expandir Central de Atendimento"');
  expect(html).not.toContain("Aprovar dosagens");
  expect(html).not.toContain("Registrar atendimento clínico");
});

test("the four attendance settings share one permission in the group editor", () => {
  const settings = WORKSPACE_PERMISSION_TREE.find(({ id }) => id === WorkspaceMenu.SETTINGS);
  expect(settings.children.filter(({ id }) => id === WorkspaceConfig.ATTENDANCE)).toEqual([
    { id: WorkspaceConfig.ATTENDANCE, label: "Central de Atendimento", field: "allowedConfigItems", children: [] },
  ]);
});

test("quick attendance and registration are listed at the same level under requests", () => {
  const requests = WORKSPACE_PERMISSION_TREE.find((node) => node.field === "allowedMenuItems" && node.id === WorkspaceMenu.REQUESTS);
  expect(requests?.children.map((node) => node.id)).toEqual([
    WorkspaceAction.MANAGE_REQUESTS, WorkspaceAction.REGISTER_PROCEDURES, WorkspaceAction.QUICK_ATTENDANCE, WorkspaceAction.ISSUE_PRESCRIPTIONS,
  ]);
});
