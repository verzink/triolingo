export function grantLocks(): void {
  const locks = { request: (_name: string, work: () => Promise<void>) => work() };
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
}
