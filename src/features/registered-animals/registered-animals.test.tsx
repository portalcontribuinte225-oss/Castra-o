import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DocumentReviewStatus, DocumentReuseScope, DocumentReuseState } from "../../../shared/document-reuse-contract.js";
import { normalizeDocumentType } from "../../domain";
import { RequestStep, requestSteps } from "../request-steps/request-steps";
import { TutorArea } from "../tutor-access/tutor-area";
import { bindProcedureIntent } from "./procedure-intent";
import { animalForRequest, pickReusableDocuments } from "./registered-request-data";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { ScheduleKind } from "../../../shared/schedule-contract.js";
import { RegisteredRequestSelection } from "./registered-request-selection";
import { ReusableDocumentChoices } from "./reusable-document-choices";
import { documentPolicyFromForm } from "./document-policy-form";
import { buildDocumentReviewDecision } from "./document-review-decisions";
import { buildRequestPayload } from "./request-payload";
import { buildDocumentSubmission, removeReusedDocument } from "./document-selection";
import { availabilityPeriod, getAvailableScheduleSlot, selectScheduleOccurrence } from "./use-schedule-availability";
import type { RegisteredRequestContext, ReusableDocumentCandidate } from "./registered-animal-types";

const user = { id: "tutor-a", role: "tutor", name: "Ana", cpf: "52998224725", municipalityId: "town-a", mustChangePassword: false };
const context: RegisteredRequestContext = { animal: { id: "animal-a", name: "Bidu", species: "Canino", sex: "Macho", breedType: "Definida", breedDescription: "Poodle", tutorship: AnimalTutorship.WITHOUT_TUTOR, declaredMicrochip: "12345" }, tutor: { name: "Ana", cpf: user.cpf, email: "ana@example.com", phone: "48999991234" }, requestTypes: [{ id: "type-a", name: "Vacinação" }, { id: "type-b", name: "Castração" }], documentTypes: [], documents: [] };
function document(overrides: Partial<ReusableDocumentCandidate> = {}): ReusableDocumentCandidate { return { attachmentId: "attachment-a", documentId: "identity", documentName: "Identidade", fileName: "identity.pdf", fileType: "application/pdf", fileSize: 100, status: DocumentReviewStatus.ATTACHED, state: DocumentReuseState.PENDING, eligible: true, receivedAt: "2026-11-01T00:00:00Z", reuseRef: { sourceRequestId: "source-a", attachmentId: "attachment-a", hash: "hash-a" }, ...overrides }; }

describe("registered procedure entry", () => {
  it.each([ScheduleKind.REGULAR, ScheduleKind.CAMPAIGN])("keeps the %s appointment through restricted login and binds it to one account", (kind) => {
    const intent = { municipalityId: "town-a", scheduleSelection: { date: "30/11/2026", occurrenceKey: `rule:${kind}`, time: "10:00", kind } };
    const bound = bindProcedureIntent(intent, { ...user, mustChangePassword: true });
    expect(bound).toEqual({ ...intent, ownerId: user.id });
    expect(bindProcedureIntent(bound, user)).toEqual(bound);
    for (const next of [null, { ...user, id: "another" }, { ...user, municipalityId: "town-b" }, { ...user, role: "analista" }]) expect(bindProcedureIntent(bound, next)).toBeNull();
  });

  it("opens the animal area without rendering requests or an administrative workspace for the intent", () => {
    const requests = vi.fn(() => <p>history</p>);
    const form = vi.fn(() => null);
    const html = renderToStaticMarkup(<TutorArea user={user} intent={{ municipalityId: "town-a" }} onIntentConsumed={() => {}} onSession={() => {}} onLogout={() => {}} renderRequests={requests} renderForm={form} downloadRecordPdf={async () => {}} createRequirement={async () => ""} />);
    expect(html).toContain("Meus animais"); expect(html).toContain("Cadastrar outro animal");
    expect(requests).not.toHaveBeenCalled(); expect(form).not.toHaveBeenCalled();
  });
});

describe("registered request context", () => {
  it("preserves the persisted breed and the answer about the tutor, and has nothing to say about a type of identification", () => {
    expect(animalForRequest(context.animal)).toMatchObject({ id: "animal-a", breedDescription: "Poodle", tutorship: AnimalTutorship.WITHOUT_TUTOR });
    const html = renderToStaticMarkup(<RegisteredRequestSelection context={context} requestTypes={context.requestTypes} selectedType="Vacinação"
      submitAttempted={false} onSelectType={() => {}} onChipChange={() => {}} />);
    expect(html).toContain("Poodle"); expect(html).toContain("Animal sem tutor"); expect(html).not.toContain("indisponível"); expect(html).toContain("A conferir");
    expect(html).toContain('value="12345"'); expect(html).toContain('readonly=""');
    expect(html).not.toContain("ana@example.com"); expect(html).not.toContain(user.cpf);
  });

  it("uses the confirmed value and ignores a chip draft belonging to a different selected animal", () => {
    const props = { requestTypes: context.requestTypes, selectedType: "", submitAttempted: false, onSelectType: () => {}, onChipChange: () => {} };
    const confirmed = { ...context, animal: { ...context.animal, confirmedMicrochip: "CONFIRMED" } };
    let html = renderToStaticMarkup(<RegisteredRequestSelection {...props} context={confirmed} />);
    expect(html).toContain('value="CONFIRMED"'); expect(html).not.toContain("12345");
    expect(html).toContain("Confirmado");
    expect(html).toMatch(/<input(?=[^>]*aria-label="Número do microchip")(?=[^>]*readonly="")(?![^>]*disabled="")/);
    const withoutChip = { ...context, animal: { ...context.animal, id: "other-animal", declaredMicrochip: "" } };
    html = renderToStaticMarkup(<RegisteredRequestSelection {...props} context={withoutChip}
      draft={{ id: "animal-a", hasChip: "Sim", microchip: "WRONG" }} />);
    expect(html).toContain("Microchipado"); expect(html).not.toContain("WRONG");
    expect(html).toMatch(/<input(?=[^>]*aria-label="Número do microchip")(?=[^>]*disabled="")(?![^>]*required="")/);
  });

  it("has the same four steps for a registered animal, a tutor and the staff", () => {
    expect(requestSteps.map((item) => item.step)).toEqual([RequestStep.TUTOR, RequestStep.ANIMAL, RequestStep.SCHEDULE, RequestStep.DOCUMENTS]);
  });
});

describe("document reuse boundaries", () => {
  it("shows the selected reused animal photo with preview and replacement controls", () => {
    const photo = document({ documentId: "animal_photo", documentName: "Foto do animal", fileName: "bidu.jpg", fileType: "image/jpeg" });
    const html = renderToStaticMarkup(<ReusableDocumentChoices candidates={[photo]} selected={photo} onSelect={() => {}} onPreview={() => {}} onRemove={() => {}} />);
    expect(html).toContain("bidu.jpg"); expect(html).toContain("Reaproveitado");
    expect(html).toContain("Ver arquivo"); expect(html).toContain("Usar outro arquivo");
    expect(html).not.toContain("<img");
  });

  it("replaces a reused photo with one upload and leaves no stale photo after a failed read", () => {
    const photo = document({ documentId: "animal_photo" });
    const identity = document({ attachmentId: "identity-file", reuseRef: { sourceRequestId: "source-b", attachmentId: "identity-file", hash: "hash-b" } });
    const selected = { animal_photo: photo, identity };
    const cleared = removeReusedDocument(selected, "animal_photo");
    expect(selected.animal_photo).toBe(photo);
    expect(buildDocumentSubmission([], cleared)).toEqual({ documents: [], reusedDocuments: [identity.reuseRef] });
    const upload = { documentId: "animal_photo", fileName: "new-photo.jpg", dataUrl: "data:image/jpeg;base64,new-photo" };
    const payload = buildRequestPayload(buildDocumentSubmission([upload], selected), user);
    expect(payload.documents).toEqual([upload]); expect(payload.reusedDocuments).toEqual([identity.reuseRef]);
    expect(payload.reusedDocuments).not.toContainEqual(photo.reuseRef);
  });

  it("selects eligible pending metadata without treating it as approved and skips expired/rejected candidates", () => {
    const pending = document();
    const newerExpired = document({ attachmentId: "expired", receivedAt: "2026-11-02T00:00:00Z", eligible: false, state: DocumentReuseState.EXPIRED });
    const rejected = document({ documentId: "residence", eligible: false, status: DocumentReviewStatus.REJECTED, state: DocumentReuseState.UNAVAILABLE });
    expect(pickReusableDocuments([pending, newerExpired, rejected])).toEqual({ identity: pending });
    const html = renderToStaticMarkup(<ReusableDocumentChoices candidates={[pending, newerExpired]} selected={pending} onSelect={() => {}} onPreview={() => {}} onRemove={() => {}} />);
    expect(html).toContain("Pendente de conferência"); expect(html).toContain("Vencido para reaproveitamento"); expect(html).toContain("Usar outro arquivo");
    expect(html).not.toContain("data:");
  });

  it("defaults old document types to request scope and validates blank/null versus positive whole days", () => {
    expect(normalizeDocumentType({ id: "legacy" })).toMatchObject({ reuseScope: DocumentReuseScope.REQUEST, reuseValidityDays: null });
    expect(documentPolicyFromForm(DocumentReuseScope.ANIMAL, " ")).toEqual({ policy: { reuseScope: DocumentReuseScope.ANIMAL, reuseValidityDays: null }, error: "" });
    expect(documentPolicyFromForm(DocumentReuseScope.TUTOR, "30").error).toBe("");
    for (const value of ["0", "-1", "1.5", "text", "36526"]) expect(documentPolicyFromForm(DocumentReuseScope.TUTOR, value).error).not.toBe("");
  });

  it("sends only explicit review decisions tied to an attachment, never client review provenance", () => {
    expect(buildDocumentReviewDecision("stable-id", DocumentReviewStatus.APPROVED)).toEqual({ attachmentId: "stable-id", decision: DocumentReviewStatus.APPROVED });
    expect(buildDocumentReviewDecision("stable-id", DocumentReviewStatus.REJECTED, " Envie uma foto legível. ")).toEqual({ attachmentId: "stable-id", decision: DocumentReviewStatus.REJECTED, note: "Envie uma foto legível." });
    expect(() => buildDocumentReviewDecision(undefined, DocumentReviewStatus.APPROVED)).toThrow("Atualize o processo");
  });

  it("forwards new acceptance and separate reuse refs, without credentials or status proof", () => {
    const ref = document().reuseRef;
    const body = buildRequestPayload({ animals: [{ id: "animal-a" }], reusedDocuments: [ref], declarationAccepted: true, temporaryPassword: "secret", workflowData: { scheduleOccurrenceKey: "day:a", scheduleSlotTime: "08:00", followUp: { enabled: false, email: "", phone: "" } } }, user);
    expect(body.animals).toEqual([{ id: "animal-a" }]); expect(body.reusedDocuments).toEqual([ref]); expect(body.declarationAccepted).toBe(true);
    expect(body.workflow_data).toMatchObject({ scheduleOccurrenceKey: "day:a", scheduleSlotTime: "08:00" });
    expect(JSON.stringify(body)).not.toContain("secret"); expect(JSON.stringify(body.reusedDocuments)).not.toContain("approved");
    const forged = buildRequestPayload({ signedAt: "old-signature", signatureDataUrl: "data:image/png;base64,AA==" }, user);
    expect(forged.declarationAccepted).toBe(false);
    expect(forged).not.toHaveProperty("signedAt");
    expect(forged).not.toHaveProperty("signatureDataUrl");
  });

  it("sends the requester's own name and e-mail, or the ones typed in the form", () => {
    expect(buildRequestPayload({ tutor_email: "" }, user)).toMatchObject({ tutor_name: user.name, tutor_email: "" });
    expect(buildRequestPayload({ tutor: "Nome do formulário", email: "form@example.com" }, user))
      .toMatchObject({ tutor_name: "Nome do formulário", tutor_email: "form@example.com" });
  });
});

describe("public aggregate availability", () => {
  const days = [{ date: "30/11/2026", occurrenceKey: "day:full", slots: [{ time: "08:00", vacancies: 10, remaining: 0 }] }, { date: "30/11/2026", occurrenceKey: "rule:other", slots: [{ time: "09:00", vacancies: 4, remaining: 2 }] }];
  it("uses remaining by animal count and preserves the selected occurrence when another local has vacancies", () => {
    expect(getAvailableScheduleSlot(days[0], 1)).toBeNull(); expect(getAvailableScheduleSlot(days[1], 2)?.time).toBe("09:00"); expect(getAvailableScheduleSlot(days[1], 3)).toBeNull();
    expect(selectScheduleOccurrence(days, "30/11/2026")?.occurrenceKey).toBe("rule:other");
    expect(selectScheduleOccurrence(days, "30/11/2026", "day:full")?.occurrenceKey).toBe("day:full");
    expect(selectScheduleOccurrence(days, "30/11/2026", "removed")).toBeUndefined();
  });
  it("queries three complete months starting with the mutirão month", () => {
    const period = availabilityPeriod("25/02/2027", new Date(2026, 10, 13));
    expect(period).toEqual({ from: "2027-02-01", to: "2027-04-30" });
  });
  it("queries the final day of the third month across years", () => {
    expect(availabilityPeriod("", new Date(2026, 10, 29))).toEqual({ from: "2026-11-01", to: "2027-01-31" });
  });
});
