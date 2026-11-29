import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AccessRequestStatus } from "../../../shared/access-request-contract.js";
import { AccessRequestsView, AccreditationFeedback, CrReviewModal } from "./access-requests-view";

it("shows the active filter and a native button for each pending accreditation", () => {
  const html = renderToStaticMarkup(<AccessRequestsView accessRequests={[
    { id: "pending", status: AccessRequestStatus.PENDING, organizationName: "Instituto Um" },
    { id: "approved", status: AccessRequestStatus.APPROVED, organizationName: "Instituto Dois" },
    { id: "rejected", status: AccessRequestStatus.REJECTED, organizationName: "Instituto Três" },
  ]} />);

  expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Pendentes<span[^>]*>1<\/span>/);
  expect(html).toMatch(/Indeferidos<span[^>]*>1<\/span>/);
  expect(html).toMatch(/<button[^>]*aria-label="Abrir credenciamento de Instituto Um"/);
  expect(html).not.toContain("Instituto Dois");
  expect(html).not.toContain('role="button"');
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
