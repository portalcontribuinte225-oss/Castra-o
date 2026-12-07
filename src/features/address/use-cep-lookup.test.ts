import { useEffect, useRef, useState } from "react";
import type { SetStateAction } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CepLookupStatus, useCepLookup } from "./use-cep-lookup";

vi.mock("react", () => ({ useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn() }));

const firstCep = "88801-123";
const secondCep = "88802-234";

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllGlobals());

function setup() {
  let status = CepLookupStatus.IDLE;
  vi.mocked(useState).mockImplementation(() => [status, (update: SetStateAction<CepLookupStatus>) => {
    status = typeof update === "function" ? update(status) : update;
  }]);
  vi.mocked(useRef).mockReturnValue({ current: null });

  const requests: { url: string; signal: AbortSignal; respond: (body: object) => void }[] = [];
  vi.stubGlobal("fetch", (url: string, { signal }: RequestInit) => new Promise<Response>((resolve) => {
    requests.push({ url, signal, respond: (body) => resolve(Response.json(body)) });
  }));

  return { requests, render: useCepLookup };
}

it("applies only the latest request when a CEP is entered again", async () => {
  const { requests, render } = setup();
  const apply = vi.fn();
  const first = render().searchCep(firstCep, apply);
  const second = render().searchCep(secondCep, apply);
  const current = render().searchCep(firstCep, apply);

  expect(requests.map(({ url }) => new URL(url).pathname)).toEqual([
    "/ws/88801123/json/",
    "/ws/88802234/json/",
    "/ws/88801123/json/",
  ]);
  expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
  expect(render().status).toBe(CepLookupStatus.LOADING);

  requests[2].respond({ logradouro: "Current street" });
  await current;
  requests[1].respond({ erro: true });
  requests[0].respond({ logradouro: "Previous street" });
  await Promise.all([first, second]);

  expect(apply).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledWith({ address: "Current street", neighborhood: "", city: "", state: "" }, expect.any(AbortSignal));
  expect(render().status).toBe(CepLookupStatus.FOUND);
});

it("ignores a response after an address edit cancels the search", async () => {
  const { requests, render } = setup();
  const apply = vi.fn();
  const search = render().searchCep(firstCep, apply);
  render().cancelLookup();
  requests[0].respond({ logradouro: "Ignored street" });
  await search;

  expect(requests[0].signal.aborted).toBe(true);
  expect(apply).not.toHaveBeenCalled();
  expect(render().status).toBe(CepLookupStatus.IDLE);
});

it("returns the municipality and state for a general CEP without a street", async () => {
  const { requests, render } = setup();
  const apply = vi.fn();
  const search = render().searchCep("88820-000", apply);
  requests[0].respond({ localidade: "Içara", uf: "SC", logradouro: "", bairro: "" });
  await search;
  expect(apply).toHaveBeenCalledWith({ address: "", neighborhood: "", city: "Içara", state: "SC" }, expect.any(AbortSignal));
  expect(render().status).toBe(CepLookupStatus.FOUND);
});

it("cancels a pending lookup for an incomplete CEP and reports an unavailable result for a complete one", async () => {
  const { requests, render } = setup();
  const apply = vi.fn();
  const previous = render().searchCep(firstCep, apply);
  await render().searchCep("88801-", apply);
  expect(requests).toHaveLength(1);
  expect(requests[0].signal.aborted).toBe(true);
  expect(render().status).toBe(CepLookupStatus.IDLE);

  const current = render().searchCep(secondCep, apply);
  requests[1].respond({ erro: true });
  requests[0].respond({ logradouro: "Ignored street" });
  await Promise.all([previous, current]);
  expect(apply).not.toHaveBeenCalled();
  expect(render().status).toBe(CepLookupStatus.NOT_FOUND);
});

it("cancels a lookup when the form closes and skips new lookups while disabled", async () => {
  const { requests, render } = setup();
  const apply = vi.fn();
  const lookup = render();
  const cleanup = vi.mocked(useEffect).mock.lastCall![0]();
  const previous = lookup.searchCep(firstCep, apply);
  if (cleanup) cleanup();
  await render(false).searchCep(secondCep, apply);

  expect(requests).toHaveLength(1);
  expect(requests[0].signal.aborted).toBe(true);
  requests[0].respond({ logradouro: "Ignored street" });
  await previous;
  expect(apply).not.toHaveBeenCalled();
});
