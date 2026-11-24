import { afterEach, describe, expect, test, vi } from "vitest";
import { unavailableOutcome, wordCheck } from "../pronunciation/test-checks";
import { ApiError } from "./client";
import {
  modelInstalled,
  pendingChecks,
  savePronunciation,
  startModelDownload,
} from "./pronunciation";
import { serve } from "./test-fetch";
import { testHealth } from "./test-health";

const { sessionId } = wordCheck;
const savePath = `/api/sessions/${sessionId}/pronunciation`;

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([true, false])("modelInstalled follows the health check (%s)", async (installed) => {
  serve({ "/api/health": () => Response.json(testHealth({ pronunciationModel: installed })) });

  await expect(modelInstalled()).resolves.toBe(installed);
});

test("startModelDownload asks the server to download the model", async () => {
  const fetchMock = serve({
    "/api/pronunciation/model": () => new Response(null, { status: 202 }),
  });

  await expect(startModelDownload()).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith("/api/pronunciation/model", { method: "POST" });
});

test("pendingChecks lists the conversations waiting for a check", async () => {
  serve({ "/api/pronunciation/pending": () => Response.json([wordCheck]) });

  await expect(pendingChecks()).resolves.toEqual([wordCheck]);
});

describe("savePronunciation", () => {
  test("PUTs the outcome as JSON", async () => {
    const fetchMock = serve({ [savePath]: () => new Response(null, { status: 204 }) });

    await expect(savePronunciation(sessionId, unavailableOutcome)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(savePath, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: '{"status":"unavailable","reason":"webgpu"}',
    });
  });

  test.each([
    [404, "Not found"],
    [409, "This conversation isn't waiting for a pronunciation check"],
  ])("a %i counts as saved", async (status, error) => {
    serve({ [savePath]: () => Response.json({ error }, { status }) });

    await expect(savePronunciation(sessionId, unavailableOutcome)).resolves.toBeUndefined();
  });

  test("throws any other error", async () => {
    serve({ [savePath]: () => Response.json({ error: "Something went wrong" }, { status: 500 }) });

    await expect(savePronunciation(sessionId, unavailableOutcome)).rejects.toThrow(
      new ApiError(500, "Something went wrong"),
    );
  });
});
