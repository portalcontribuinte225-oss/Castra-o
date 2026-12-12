import { useEffect, useId, useState } from "react";
import type { ReactElement, SetStateAction } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMediaQuery } from "../../components/use-media-query";
import { PwaInstallPrompt } from "./pwa-install-prompt";

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: vi.fn(),
  useId: vi.fn(),
  useState: vi.fn(),
}));
vi.mock("../../components/use-media-query", () => ({ useMediaQuery: vi.fn() }));

const safari = "iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1";
const dismissKey = "castragestao:pwa-dismissed";
let state: unknown[];
let index: number;
let browser: EventTarget;
let storage: Map<string, string>;

beforeEach(() => {
  vi.resetAllMocks();
  state = [];
  storage = new Map();
  browser = Object.assign(new EventTarget(), { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  } });
  vi.stubGlobal("window", browser);
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.mocked(useMediaQuery).mockReturnValue(false);
  vi.mocked(useId).mockReturnValue("install-help");
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const slot = index++;
    if (!(slot in state)) state[slot] = typeof initial === "function" ? initial() : initial;
    return [state[slot], (update) => { state[slot] = typeof update === "function" ? update(state[slot]) : update; }];
  });
});

afterEach(() => vi.unstubAllGlobals());

function render(visible = true) {
  index = 0;
  return PwaInstallPrompt({ visible });
}

function action(node: ReturnType<typeof render>, label: string) {
  const children = node?.props.children as (ReactElement | null)[];
  return children.find((child) => child?.props.children === label || child?.props["aria-label"] === label)?.props.onClick;
}

it("uses Safari instructions and remembers a close across visits", () => {
  vi.stubGlobal("navigator", { userAgent: safari });
  const banner = render();
  expect(renderToStaticMarkup(banner)).toContain("Como instalar");
  action(banner, "Como instalar")();
  expect(renderToStaticMarkup(render())).toMatch(/<p id="install-help" class="pwa-install-instructions">.*Adicionar à Tela de Início/);

  action(render(), "Fechar aviso de instalação")();
  state = [];
  expect(storage.get(dismissKey)).toBe("1");
  expect(render()).toBeNull();
});

it("consumes the native offer once even when the user cancels", async () => {
  expect(render()).toBeNull();
  const cleanup = vi.mocked(useEffect).mock.lastCall?.[0]();
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt, userChoice: Promise.resolve({ outcome: "dismissed" }),
  });
  browser.dispatchEvent(event);

  expect(event.defaultPrevented).toBe(true);
  expect(render(false)).toBeNull();
  const banner = render();
  expect(renderToStaticMarkup(banner)).toContain("Instalar app");
  await action(banner, "Instalar app")();
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(render()).toBeNull();
  if (cleanup) cleanup();
});

it("hides the Safari invitation when launched as an app", () => {
  vi.stubGlobal("navigator", { userAgent: safari, standalone: true });
  expect(render()).toBeNull();
  vi.stubGlobal("navigator", { userAgent: safari });
  vi.mocked(useMediaQuery).mockReturnValue(true);
  expect(render()).toBeNull();
});
