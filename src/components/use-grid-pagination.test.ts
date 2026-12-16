import { useState, type SetStateAction } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useGridPagination } from "./use-grid-pagination";

vi.mock("react", () => ({ useState: vi.fn() }));

const storage = new Map<string, string>();
let slots: unknown[];
let index: number;

beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (value: SetStateAction<unknown>) => void] => {
    const slot = index++;
    if (!(slot in slots)) slots[slot] = typeof initial === "function" ? initial() : initial;
    return [slots[slot], (next) => { slots[slot] = typeof next === "function" ? next(slots[slot]) : next; }];
  });
});

afterEach(() => vi.unstubAllGlobals());

function mount(view: string) {
  slots = [];
  return (city = "a", search = "", filters: string[] = []) => {
    index = 0;
    return useGridPagination(view, JSON.stringify([city, search, filters]));
  };
}

it("remembers the selected size independently for each grid and resets the page when it changes", () => {
  const requests = mount("requests");
  expect(requests().pageSize).toBe(30);
  requests().setPage(3);
  expect(requests().page).toBe(3);
  requests().setPageSize(50);
  expect(requests()).toMatchObject({ page: 1, pageSize: 50 });
  mount("animals")().setPageSize(100);
  expect(mount("accreditations")().pageSize).toBe(30);
  expect(mount("requests")().pageSize).toBe(50);
  expect(mount("animals")().pageSize).toBe(100);
});

it("starts on page one after a municipality, search or filter change", () => {
  const render = mount("animals");
  render().setPage(3);
  expect(render("b").page).toBe(1);
  render("b").setPage(2);
  expect(render("b", "Mel").page).toBe(1);
  render("b", "Mel").setPage(3);
  expect(render("b", "Mel", ["Felina"]).page).toBe(1);
});

it("rejects invalid sizes and still works without browser storage", () => {
  storage.set("castragestao:grid-page-size:requests", "12");
  const render = mount("requests");
  expect(render().pageSize).toBe(30);
  render().setPageSize(12);
  expect(render().pageSize).toBe(30);
  vi.stubGlobal("localStorage", undefined);
  const unavailable = mount("animals");
  expect(unavailable().pageSize).toBe(30);
  unavailable().setPageSize(100);
  expect(unavailable().pageSize).toBe(100);
});
