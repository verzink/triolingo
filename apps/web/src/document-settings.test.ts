import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useDocumentSettings } from "./document-settings";

const html = document.documentElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  html.removeAttribute("data-theme");
  html.removeAttribute("data-motion");
});

function htmlAttributes() {
  return { theme: html.getAttribute("data-theme"), motion: html.getAttribute("data-motion") };
}

function remembered() {
  return {
    theme: localStorage.getItem("triolingo-theme"),
    motion: localStorage.getItem("triolingo-motion"),
  };
}

function startAfterAVisitWithDarkAndReducedMotion() {
  localStorage.setItem("triolingo-theme", "dark");
  localStorage.setItem("triolingo-motion", "reduce");
  html.setAttribute("data-theme", "dark");
  html.setAttribute("data-motion", "reduce");
}

test("keeps the theme and motion the page started with while the settings load", () => {
  startAfterAVisitWithDarkAndReducedMotion();

  renderHook(() => useDocumentSettings(undefined));

  expect(htmlAttributes()).toEqual({ theme: "dark", motion: "reduce" });
  expect(remembered()).toEqual({ theme: "dark", motion: "reduce" });
});

test("applies and remembers the saved theme and reduced motion once the settings load", () => {
  const { rerender } = renderHook(useDocumentSettings, {
    initialProps: { theme: "dark", reduceMotion: true },
  });

  expect(htmlAttributes()).toEqual({ theme: "dark", motion: "reduce" });
  expect(remembered()).toEqual({ theme: "dark", motion: "reduce" });

  rerender({ theme: "light", reduceMotion: true });

  expect(htmlAttributes()).toEqual({ theme: "light", motion: "reduce" });
  expect(remembered()).toEqual({ theme: "light", motion: "reduce" });
});

test("forgets the theme and motion once the settings follow the system again", () => {
  startAfterAVisitWithDarkAndReducedMotion();

  renderHook(() => useDocumentSettings({ theme: "system", reduceMotion: false }));

  expect(htmlAttributes()).toEqual({ theme: null, motion: null });
  expect(remembered()).toEqual({ theme: null, motion: null });
});

test("still applies the theme and motion when the browser blocks site data", () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException(
      "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
      "SecurityError",
    );
  });

  const { rerender } = renderHook(useDocumentSettings, {
    initialProps: { theme: "dark", reduceMotion: true },
  });

  expect(htmlAttributes()).toEqual({ theme: "dark", motion: "reduce" });

  rerender({ theme: "system", reduceMotion: false });

  expect(htmlAttributes()).toEqual({ theme: null, motion: null });
});
