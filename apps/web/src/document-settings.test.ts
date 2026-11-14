import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useDocumentSettings } from "./document-settings";

const html = document.documentElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  html.removeAttribute("data-motion");
});

function motionFlag() {
  return {
    attribute: html.getAttribute("data-motion"),
    remembered: localStorage.getItem("triolingo-motion"),
  };
}

test("keeps the starting flag while the settings load", () => {
  localStorage.setItem("triolingo-motion", "reduce");
  html.setAttribute("data-motion", "reduce");

  renderHook(() => useDocumentSettings(undefined));

  expect(motionFlag()).toEqual({ attribute: "reduce", remembered: "reduce" });
});

test("sets and remembers the flag while reduced motion is on", () => {
  const { rerender } = renderHook(useDocumentSettings, {
    initialProps: { reduceMotion: true },
  });

  expect(motionFlag()).toEqual({ attribute: "reduce", remembered: "reduce" });

  rerender({ reduceMotion: false });

  expect(motionFlag()).toEqual({ attribute: null, remembered: null });
});

test("still sets the flag when site data is blocked", () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Access is denied for this document.", "SecurityError");
  });

  const { rerender } = renderHook(useDocumentSettings, {
    initialProps: { reduceMotion: true },
  });

  expect(html.getAttribute("data-motion")).toBe("reduce");

  rerender({ reduceMotion: false });

  expect(html.getAttribute("data-motion")).toBeNull();
});
