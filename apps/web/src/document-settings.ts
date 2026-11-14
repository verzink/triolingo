import type { Settings } from "@triolingo/shared/settings";
import { useEffect } from "react";

const motionAttribute = "data-motion";
const motionKey = "triolingo-motion";

export const startedWithReducedMotion =
  document.documentElement.getAttribute(motionAttribute) === "reduce";

export function useDocumentSettings(settings: Pick<Settings, "reduceMotion"> | undefined) {
  const reduceMotion = settings?.reduceMotion;

  useEffect(() => {
    if (reduceMotion !== undefined) {
      rememberMotion(reduceMotion);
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

function rememberMotion(reduce: boolean) {
  const html = document.documentElement;
  const storage = siteStorage();
  if (reduce) {
    html.setAttribute(motionAttribute, "reduce");
    storage?.setItem(motionKey, "reduce");
  } else {
    html.removeAttribute(motionAttribute);
    storage?.removeItem(motionKey);
  }
}
