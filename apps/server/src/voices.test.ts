import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import { localHeaders, testApp } from "./test-app";
import { type VoiceCatalog, createVoiceCatalog } from "./voices";
import fixture from "./voices.fixture.json";

afterEach(() => {
  mock.restore();
});

function fetchFixture() {
  return Promise.resolve(fixture);
}

async function voiceNames(catalog: VoiceCatalog, language: LanguageCode) {
  const voices = await catalog.list(language);
  return voices.map((voice) => voice.name);
}

test("the catalog lists the aura-2 voices of each language sorted by name, falling back to the capitalised voice name", async () => {
  const catalog = createVoiceCatalog(fetchFixture);

  expect(await voiceNames(catalog, "en")).toEqual(["Draco", "Hyperion", "Thalia"]);
  expect(await voiceNames(catalog, "es")).toEqual(["Álvaro", "Diana"]);
  expect(await voiceNames(catalog, "fr")).toEqual(["Agathe"]);
  expect(await voiceNames(catalog, "de")).toEqual([]);
});

test("the catalog reads each voice's gender from its tags", async () => {
  const catalog = createVoiceCatalog(fetchFixture);

  const voices = await catalog.list("en");

  expect(voices.map(({ name, gender }) => ({ name, gender }))).toEqual([
    { name: "Draco", gender: "masculine" },
    { name: "Hyperion", gender: "masculine" },
    { name: "Thalia", gender: "feminine" },
  ]);
});

test("a voice without a gender tag has no gender", async () => {
  const catalog = createVoiceCatalog(() =>
    Promise.resolve({
      tts: [
        {
          name: "maarten",
          canonical_name: "aura-2-maarten-nl",
          architecture: "aura-2",
          languages: ["nl"],
          metadata: { display_name: null, accent: "Dutch", sample: null, tags: ["calm", "warm"] },
        },
      ],
    }),
  );

  expect(await catalog.list("nl")).toEqual([
    { id: "aura-2-maarten-nl", name: "Maarten", accent: "Dutch", sampleUrl: null, gender: null },
  ]);
});

test("the catalog is fetched once across calls", async () => {
  const fetchCatalog = mock(fetchFixture);
  const catalog = createVoiceCatalog(fetchCatalog);

  await catalog.list("en");
  await catalog.list("es");

  expect(fetchCatalog).toHaveBeenCalledTimes(1);
});

test("GET /api/voices responds with the voices of the requested language", async () => {
  const app = testApp({ voices: createVoiceCatalog(fetchFixture) });

  const response = await app.request("/api/voices?language=es", { headers: localHeaders });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([
    {
      id: "aura-2-alvaro-es",
      name: "Álvaro",
      accent: "Peninsular",
      sampleUrl:
        "https://cdn.sanity.io/files/0dsbfl6j/production/fd081e898867bd462ced865a180d5283af3b0e1c.wav",
      gender: "masculine",
    },
    {
      id: "aura-2-diana-es",
      name: "Diana",
      accent: "Peninsular",
      sampleUrl:
        "https://cdn.sanity.io/files/0dsbfl6j/production/0203de493eddb33e661f6d3b2eb4502f26ca8d41.wav",
      gender: "feminine",
    },
  ]);
});

test("GET /api/voices rejects a missing or unsupported language", async () => {
  const fetchCatalog = mock(fetchFixture);
  const app = testApp({ voices: createVoiceCatalog(fetchCatalog) });

  const missing = await app.request("/api/voices", { headers: localHeaders });
  const unsupported = await app.request("/api/voices?language=pt", { headers: localHeaders });

  expect(missing.status).toBe(400);
  expect(unsupported.status).toBe(400);
  expect(await unsupported.json()).toEqual({
    error: 'language: Invalid option: expected one of "en"|"es"|"fr"|"de"|"it"|"nl"',
  });
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("a failed catalog fetch responds with 502 and the next request fetches again", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Network is down");
  const fetchCatalog = mock(fetchFixture).mockRejectedValueOnce(failure);
  const app = testApp({ voices: createVoiceCatalog(fetchCatalog) });

  const failed = await app.request("/api/voices?language=fr", { headers: localHeaders });
  const retried = await app.request("/api/voices?language=fr", { headers: localHeaders });

  expect(failed.status).toBe(502);
  expect(await failed.json()).toEqual({ error: "Voice list unavailable" });
  expect(consoleError).toHaveBeenCalledWith(failure);
  expect(retried.status).toBe(200);
  expect(fetchCatalog).toHaveBeenCalledTimes(2);
});
