import type { Settings } from "@triolingo/shared/settings";
import { useEffect } from "react";

export function useDocumentSettings(
  settings: Pick<Settings, "theme" | "reduceMotion"> | undefined,
) {
  const theme = settings?.theme;
  useHtmlAttribute("data-theme", theme === "system" ? undefined : theme);
  useHtmlAttribute("data-motion", settings?.reduceMotion ? "reduce" : undefined);
}

function useHtmlAttribute(name: string, value: string | undefined) {
  useEffect(() => {
    if (value === undefined) {
      document.documentElement.removeAttribute(name);
    } else {
      document.documentElement.setAttribute(name, value);
    }
  }, [name, value]);
}
