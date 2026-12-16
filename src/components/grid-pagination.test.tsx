import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GridPagination } from "./grid-pagination";
import { lastGridPage, localGridPage } from "./use-grid-pagination";

function renderPage(page: number, total = 67, busy = false) {
  return renderToStaticMarkup(
    <GridPagination page={page} pageSize={30} total={total} busy={busy} setPage={vi.fn()} setPageSize={vi.fn()} />,
  );
}

it("groups the size selector and page controls and reserves the range for screen readers", () => {
  const html = renderPage(3);
  expect(html).toMatch(/Por página.*<select[^>]+aria-label="Registros por página".*>Anterior<.*Página 3.*>Próxima</);
  expect(html).not.toContain("Exibir");
  expect(html.match(/<option value="\d+"/g)).toEqual(['<option value="30"', '<option value="50"', '<option value="100"']);
  expect(html).toContain('<span class="tw:sr-only">. Mostrando 61–67 de 67</span>');
  expect(html.match(/Mostrando/g)).toHaveLength(1);
  expect(renderPage(3, 61)).toContain("Mostrando 61–61 de 61");
});

it.each([
  { page: 1, total: 67, previous: false, next: true },
  { page: 2, total: 67, previous: true, next: true },
  { page: 3, total: 67, previous: true, next: false },
  { page: 1, total: 30, previous: false, next: false },
  { page: 1, total: 0, previous: false, next: false },
])("limits navigation on page $page with $total records", ({ page, total, previous, next }) => {
  const html = renderPage(page, total);
  expect(/<button[^>]*disabled=""[^>]*>Anterior</.test(html)).toBe(!previous);
  expect(/<button[^>]*disabled=""[^>]*>Próxima</.test(html)).toBe(!next);
  if (!total) expect(html).toContain("Nenhum registro");
});

it("blocks both directions and omits stale counts during loading or errors", () => {
  const html = renderPage(2, 67, true);
  expect(html.match(/<button[^>]*disabled=""/g)).toHaveLength(2);
  expect(html).not.toContain("Mostrando");
});

it("uses the last available local page after the result count shrinks", () => {
  const items = Array.from({ length: 35 }, (_, index) => index + 1);
  const page = Math.min(3, lastGridPage(items.length, 30));
  expect(localGridPage(items, page, 30)).toEqual([31, 32, 33, 34, 35]);
  expect(renderPage(page, items.length)).toContain("Mostrando 31–35 de 35");
  expect(lastGridPage(0, 30)).toBe(1);
});
