import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccessRequestStatus } from "../../../shared/access-request-contract.js";
import { AccessRequestsView, AccreditationFeedback, CrReviewModal } from "./access-requests-view";
import { filterAccessRequests, matchesAccessRequestSearch } from "./access-request-filters";
import { DataGridRow } from "../../components/data-grid";
import { GridPagination } from "../../components/grid-pagination";

it("shows the pending shortcut and an openable row with the accreditation protocol", () => {
  const html = renderToStaticMarkup(<AccessRequestsView accessRequests={[
    { id: "pending", status: AccessRequestStatus.PENDING, organizationName: "Instituto Um", protocol: "000031/2026" },
    { id: "approved", status: AccessRequestStatus.APPROVED, organizationName: "Instituto Dois" },
    { id: "rejected", status: AccessRequestStatus.REJECTED, organizationName: "Instituto Três" },
  ]} />);

  expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Pendentes<span[^>]*>1<\/span>/);
  expect(html).toMatch(/<tr[^>]*tabindex="0"[^>]*aria-label="Abrir credenciamento de Instituto Um"/);
  expect(html).toContain("#000031/2026");
  expect(html).toContain("Mostrando 1–1 de 1");
  expect(html).not.toContain("Instituto Dois");
  expect(html).not.toContain('role="button"');
});

it("counts each group within the other selections and searches the official protocol and masked CPF", () => {
  const pending = { protocol: "000031/2026", status: AccessRequestStatus.PENDING, requesterType: "ONG", assignedSector: "ONGs", responsibleCpf: "52998224725" };
  const approved = { status: AccessRequestStatus.APPROVED, requesterType: "ONG", assignedSector: "ONGs" };
  const protector = { status: AccessRequestStatus.PENDING, requesterType: "PROTETOR", assignedSector: "Protetores" };
  const result = filterAccessRequests([pending, approved, protector], { status: [AccessRequestStatus.PENDING], type: ["ONG"], sector: [] });
  expect(result.items).toEqual([pending]);
  expect(result.groups[0].counts).toEqual({ [AccessRequestStatus.PENDING]: 1, [AccessRequestStatus.APPROVED]: 1 });
  expect(result.groups[1].counts).toEqual({ ONG: 1, PROTETOR: 1 });
  expect(matchesAccessRequestSearch(pending, "529.982.247-25")).toBe(true);
  expect(matchesAccessRequestSearch(pending, "#000031/2026")).toBe(true);
});

it("opens the focused row with Enter or Space and leaves nested controls independent", () => {
  const open = vi.fn();
  const row = {};
  const preventDefault = vi.fn();
  const { onKeyDown } = DataGridRow({ label: "Abrir", onOpen: open, children: null }).props;
  for (const key of ["Enter", " "]) onKeyDown({ key, target: row, currentTarget: row, preventDefault });
  onKeyDown({ key: "Enter", target: {}, currentTarget: row, preventDefault });
  expect(open.mock.calls).toEqual([[row], [row]]);
  expect(preventDefault).toHaveBeenCalledTimes(2);
});

it("uses the same page sizes and clips the displayed range on the last page", () => {
  const html = renderToStaticMarkup(<GridPagination page={3} pageSize={30} total={61} setPage={vi.fn()} setPageSize={vi.fn()} />);
  expect(html).toContain("Mostrando 61–61 de 61");
  expect(html).toContain('<option value="50">50</option>');
  expect(html).toContain('<option value="100">100</option>');
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Próxima<\/button>/);
});

it("labels both accreditation decisions and shows the initial password in its own area", () => {
  const approved = renderToStaticMarkup(<AccreditationFeedback approved temporaryPassword="temporary-test" dismiss={() => {}} />);
  expect(approved).toContain('<strong role="status">Credenciamento aprovado</strong>');
  expect(approved).toMatch(/Senha inicial[\s\S]*?<code[^>]*>temporary-test<\/code>/);
  const rejected = renderToStaticMarkup(<AccreditationFeedback approved={false} dismiss={() => {}} />);
  expect(rejected).toContain('<strong role="status">Credenciamento indeferido</strong>');
  expect(rejected).not.toContain("Senha inicial");
});

it("shows the organization's CNPJ and the responsible person's CPF in separate fields", () => {
  const item = { requesterType: "ONG", organizationName: "Instituto Um", organizationCnpj: "12ABC34501DE35", responsibleCpf: "52998224725" };
  const ong = renderToStaticMarkup(<CrReviewModal item={item} />);
  expect(ong).toMatch(/CNPJ da organização<\/span><div[^>]*>12\.ABC\.345\/01DE-35/);
  expect(ong).toMatch(/CPF do responsável<\/span><div[^>]*>529\.982\.247-25/);
  const protector = renderToStaticMarkup(<CrReviewModal item={{ ...item, requesterType: "PROTETOR" }} />);
  expect(protector).toContain("CPF do responsável");
  expect(protector).not.toContain("CNPJ da organização");
});
