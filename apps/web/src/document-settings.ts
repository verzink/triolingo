import type { Settings } from "@triolingo/shared/settings";
import { useEffect } from "react";

type RememberedAttribute = { attribute: string; key: string };

const rememberedTheme: RememberedAttribute = { attribute: "data-theme", key: "triolingo-theme" };
const rememberedMotion: RememberedAttribute = { attribute: "data-motion", key: "triolingo-motion" };

const themeAttribute = document.documentElement.getAttribute(rememberedTheme.attribute);

export const startingTheme =
  themeAttribute === "light" || themeAttribute === "dark" ? themeAttribute : undefined;

export const startedWithReducedMotion =
  document.documentElement.getAttribute(rememberedMotion.attribute) === "reduce";

export function useDocumentSettings(
  settings: Pick<Settings, "theme" | "reduceMotion"> | undefined,
) {
  const theme = settings?.theme;
  const reduceMotion = settings?.reduceMotion;

  useEffect(() => {
    if (theme !== undefined) {
      applyAndRemember(rememberedTheme, theme === "system" ? null : theme);
    }
  }, [theme]);

  useEffect(() => {
    if (reduceMotion !== undefined) {
      applyAndRemember(rememberedMotion, reduceMotion ? "reduce" : null);
    }
  }, [reduceMotion]);
}

function siteStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function applyAndRemember({ attribute, key }: RememberedAttribute, value: string | null) {
  const html = document.documentElement;
  const storage = siteStorage();
  if (value === null) {
    html.removeAttribute(attribute);
    storage?.removeItem(key);
  } else {
    html.setAttribute(attribute, value);
    storage?.setItem(key, value);
  }
}
