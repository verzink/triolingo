import { fetchOk } from "./client";

export async function deletePracticeData(): Promise<void> {
  await fetchOk("/api/data", { method: "DELETE" });
}
