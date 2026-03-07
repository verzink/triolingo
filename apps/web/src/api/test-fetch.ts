import { vi } from "vitest";

export function serve(routes: Record<string, () => Response>) {
  const fetchMock = vi.fn((path: string) => {
    const respond = routes[path];
    return respond === undefined
      ? Promise.reject(new TypeError("Failed to fetch"))
      : Promise.resolve(respond());
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
