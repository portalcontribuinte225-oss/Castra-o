import { useRef, useState } from "react";
import type { SetStateAction } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { readFileAsDataUrl } from "../../utils";
import { useProcedureRequestAttachments } from "./use-procedure-request-attachments";

vi.mock("react", () => ({ useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { validateDocument: vi.fn() } }));
vi.mock("../../utils", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../utils")>(),
  readFileAsDataUrl: vi.fn(),
}));

const proof = { id: "proof", name: "Proof", required: true, accept: ["application/pdf"] };
const identity = { ...proof, id: "identity", name: "Identity" };
const dataUrl = "data:application/pdf;base64,dGVzdA==";
const approved = { status: "approved" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readFileAsDataUrl).mockResolvedValue(dataUrl);
  vi.mocked(api.validateDocument).mockResolvedValue(approved);
});

function setup() {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const index = stateIndex++;
    if (states.length === index) states.push(typeof initial === "function" ? initial() : initial);
    return [states[index], (update: SetStateAction<unknown>) => {
      states[index] = typeof update === "function" ? update(states[index]) : update;
    }];
  });
  vi.mocked(useRef).mockImplementation((initial) => {
    const index = refIndex++;
    if (refs.length === index) refs.push({ current: initial });
    return refs[index];
  });
  const options = {
    requestTypes: [{ id: "request-type", documents: [proof, identity] }],
    documentTypes: [],
    contextLoading: false,
    municipalityId: "municipality",
    aiSettings: { active: true },
    onPhotoError: vi.fn(),
  };
  return function render() {
    stateIndex = 0;
    refIndex = 0;
    return useProcedureRequestAttachments(options);
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function pdf(name: string) {
  return new File(["test"], name, { type: "application/pdf" });
}

it("keeps the latest file when analyses finish out of order and preserves other attachments", async () => {
  const render = setup();
  const first = deferred<typeof approved>();
  const other = deferred<typeof approved>();
  const validate = vi.mocked(api.validateDocument);
  validate.mockReturnValueOnce(first.promise).mockReturnValueOnce(other.promise);
  const firstUpload = render().handleDocumentFile(proof, pdf("first.pdf"));
  await vi.waitFor(() => expect(validate).toHaveBeenCalledTimes(1));
  expect(validate).toHaveBeenCalledWith({
    municipalityId: "municipality",
    documentId: "proof",
    requestTypeIds: ["request-type"],
    file: { name: "first.pdf", dataUrl },
  });
  const otherUpload = render().handleDocumentFile(identity, pdf("identity.pdf"));
  await vi.waitFor(() => expect(validate).toHaveBeenCalledTimes(2));

  await render().handleDocumentFile(proof, pdf("replacement.pdf"));
  first.resolve(approved);
  other.resolve(approved);
  await Promise.all([firstUpload, otherUpload]);

  expect(render().uploadedDocumentsToSend.map((upload) => upload.fileName)).toEqual(["replacement.pdf", "identity.pdf"]);
});

it("discards a result when its attachment is removed during analysis", async () => {
  const render = setup();
  const analysis = deferred<typeof approved>();
  vi.mocked(api.validateDocument).mockReturnValueOnce(analysis.promise);
  const upload = render().handleDocumentFile(proof, pdf("removed.pdf"));
  await vi.waitFor(() => expect(api.validateDocument).toHaveBeenCalledTimes(1));

  render().removeDocumentFile(proof.id);
  analysis.resolve(approved);
  await upload;

  expect(render().documentUploads[proof.id]).toBeUndefined();
  expect(render().uploadedDocumentsToSend).toEqual([]);
});

it("keeps the old file out of the submission while the replacement is read or if the read fails", async () => {
  const render = setup();
  await render().handleDocumentFile(proof, pdf("previous.pdf"));
  expect(render().uploadedDocumentsToSend).toMatchObject([{ fileName: "previous.pdf" }]);

  const read = deferred<string>();
  vi.mocked(readFileAsDataUrl).mockReturnValueOnce(read.promise);
  const upload = render().handleDocumentFile(proof, pdf("unreadable.pdf"));

  expect(render().documentUploads[proof.id]).toMatchObject({ fileName: "unreadable.pdf", status: "checking" });
  expect(render().uploadedDocumentsToSend).toEqual([]);
  expect(render().hasUnsendableDocument).toBe(true);

  read.reject(new Error("Read failed"));
  await upload;
  expect(render().documentUploads[proof.id]).toMatchObject({ fileName: "unreadable.pdf", status: "rejected" });
  expect(render().uploadedDocumentsToSend).toEqual([]);
  expect(render().hasUnsendableDocument).toBe(true);
});

it("invalidates both document and photo reads when the procedures change", async () => {
  const render = setup();
  const read = deferred<string>();
  vi.mocked(readFileAsDataUrl).mockReturnValue(read.promise);
  const upload = render().handleDocumentFile(proof, pdf("pending.pdf"));
  const photo = render().handleAnimalPhotoFile(new File(["test"], "animal.png", { type: "image/png" }));
  expect(render().animalPhotoLoading).toBe(true);

  render().resetForProcedureChange();
  read.resolve(dataUrl);
  await Promise.all([upload, photo]);

  expect(render().documentUploads).toEqual({});
  expect(render().animalPhotoLoading).toBe(false);
  expect(api.validateDocument).not.toHaveBeenCalled();
});
