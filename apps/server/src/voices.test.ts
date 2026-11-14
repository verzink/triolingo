import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import { expectError, get, testApp } from "./test-app";
import { createVoiceCatalog } from "./voices";
import fixture from "./voices.fixture.json";

afterEach(() => {
  mock.restore();
});

function fetchFixture() {
  return Promise.resolve(fixture);
}

describe("createVoiceCatalog", () => {
  test.each<[LanguageCode, string[]]>([
    ["en", ["Draco", "Hyperion", "Thalia"]],
    ["es", ["Álvaro", "Diana"]],
    ["fr", ["Agathe"]],
    ["de", []],
  ])("lists the aura-2 voices of %s by name", async (language, names) => {
    const voices = await createVoiceCatalog(fetchFixture).list(language);

    expect(voices.map((voice) => voice.name)).toEqual(names);
  });

  test("reads the gender from the tags", async () => {
    const voices = await createVoiceCatalog(fetchFixture).list("en");

    expect(voices.map(({ name, gender }) => ({ name, gender }))).toEqual([
      { name: "Draco", gender: "masculine" },
      { name: "Hyperion", gender: "masculine" },
      { name: "Thalia", gender: "feminine" },
    ]);
  });

  test("no gender tag means no gender", async () => {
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

  test("fetches once across calls", async () => {
    const fetchCatalog = mock(fetchFixture);
    const catalog = createVoiceCatalog(fetchCatalog);

    await catalog.list("en");
    await catalog.list("es");

    expect(fetchCatalog).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/voices", () => {
  test("400 for an unsupported language", async () => {
    const fetchCatalog = mock(fetchFixture);
    const app = testApp({ voices: createVoiceCatalog(fetchCatalog) });

    const response = await get(app, "/api/voices?language=pt");

    await expectError(
      response,
      400,
      'language: Invalid option: expected one of "en"|"es"|"fr"|"de"|"it"|"nl"',
    );
    expect(fetchCatalog).not.toHaveBeenCalled();
  });

  test("retries the catalog after a 502", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("Network is down");
    const fetchCatalog = mock(fetchFixture).mockRejectedValueOnce(failure);
    const app = testApp({ voices: createVoiceCatalog(fetchCatalog) });

    await expectError(await get(app, "/api/voices?language=fr"), 502, "Voice list unavailable");
    const retried = await get(app, "/api/voices?language=fr");

    expect(logged).toHaveBeenCalledWith(failure);
    expect(retried.status).toBe(200);
    expect(await retried.json()).toMatchObject([{ id: "aura-2-agathe-fr", name: "Agathe" }]);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  });
});
