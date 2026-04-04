import { useEffect, useRef, useState } from "react";

export const systemMicrophone = "";

const standInIds = new Set(["", "default", "communications"]);

export function microphoneChoices(
  devices: readonly Pick<MediaDeviceInfo, "deviceId" | "kind" | "label">[],
  saved: string | null,
): { options: { value: string; label: string }[]; listed: boolean } {
  const named = devices
    .filter(
      ({ deviceId, kind, label }) =>
        kind === "audioinput" && label !== "" && !standInIds.has(deviceId),
    )
    .map(({ deviceId, label }) => ({ value: deviceId, label }));
  const listed = named.length > 0;
  const missing =
    saved !== null && !named.some(({ value }) => value === saved)
      ? [{ value: saved, label: listed ? "Saved microphone (not connected)" : "Saved microphone" }]
      : [];
  return {
    options: [{ value: systemMicrophone, label: "System default" }, ...named, ...missing],
    listed,
  };
}

export function useMicrophones(): { devices: MediaDeviceInfo[]; listAgain: () => void } {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const relist = useRef(() => {});

  useEffect(() => {
    const { mediaDevices } = navigator;
    const listening = new AbortController();
    const list = () => {
      void mediaDevices.enumerateDevices().then((listed) => {
        if (!listening.signal.aborted) {
          setDevices(listed);
        }
      });
    };
    list();
    relist.current = list;
    mediaDevices.addEventListener("devicechange", list, { signal: listening.signal });
    return () => listening.abort();
  }, []);

  return { devices, listAgain: () => relist.current() };
}
