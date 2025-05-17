import { renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useDocumentSettings } from "./document-settings";

function htmlAttributes() {
  const html = document.documentElement;
  return { theme: html.getAttribute("data-theme"), motion: html.getAttribute("data-motion") };
}

test("applies the theme and reduced motion to the html element once the settings load", () => {
  const { rerender, unmount } = renderHook(useDocumentSettings);
  expect(htmlAttributes()).toEqual({ theme: null, motion: null });

  rerender({ theme: "dark", reduceMotion: true });
  expect(htmlAttributes()).toEqual({ theme: "dark", motion: "reduce" });

  rerender({ theme: "system", reduceMotion: false });
  expect(htmlAttributes()).toEqual({ theme: null, motion: null });

  rerender({ theme: "light", reduceMotion: true });
  expect(htmlAttributes()).toEqual({ theme: "light", motion: "reduce" });

  unmount();
  expect(htmlAttributes()).toEqual({ theme: null, motion: null });
});
