import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { settingsQuery } from "./api/queries";
import { startedWithReducedMotion } from "./document-settings";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToSystemMotion(onChange: () => void): () => void {
  const query = matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function systemReducesMotion(): boolean {
  return matchMedia(reducedMotionQuery).matches;
}

export function useReducedMotion(): boolean {
  const systemReduces = useSyncExternalStore(subscribeToSystemMotion, systemReducesMotion);
  const { data: settings } = useQuery(settingsQuery);
  return systemReduces || (settings?.reduceMotion ?? startedWithReducedMotion);
}
