import type { LanguageCode } from "@triolingo/shared/languages";
import { describe, expect, test } from "vitest";
import { takeSentences } from "./sentences";

function take(text: string, language: LanguageCode = "en") {
  const { sentences, rest } = takeSentences(text, language);
  return [sentences, rest];
}

function speak(deltas: string[], language: LanguageCode): string[] {
  const spoken: string[] = [];
  let rest = "";
  for (const delta of deltas) {
    const taken = takeSentences(rest + delta, language);
    spoken.push(...taken.sentences);
    rest = taken.rest;
  }
  const last = rest.trim();
  return last === "" ? spoken : [...spoken, last];
}

function deltasOf(text: string, size: number): string[] {
  return Array.from({ length: Math.ceil(text.length / size) }, (_, index) =>
    text.slice(index * size, (index + 1) * size),
  );
}

describe("takeSentences", () => {
  test("takes finished sentences off the front and keeps the rest", () => {
    expect(take("  Hi there!  How are you? I was just ")).toEqual([
      ["Hi there!", "How are you?"],
      "I was just ",
    ]);
  });

  test("keeps 3.5 whole by waiting for the next word", () => {
    expect(take("It takes 3.")).toEqual([[], "It takes 3."]);
    expect(take("It takes 3. ")).toEqual([[], "It takes 3. "]);
    expect(take("It takes 3.5 hours. Wow")).toEqual([["It takes 3.5 hours."], "Wow"]);
  });

  test("a run of marks is one ending", () => {
    expect(take("Really?! Well... Maybe… Sure")).toEqual([
      ["Really?!", "Well...", "Maybe…"],
      "Sure",
    ]);
  });

  test("line breaks end sentences", () => {
    expect(take("Hi\n\nHow are you\nI")).toEqual([["Hi", "How are you"], "I"]);
  });

  test.each<[LanguageCode, string]>([
    ["en", `You can say "What's up?" when you meet a friend.`],
    ["es", "Bueno... no sé, la verdad."],
    ["fr", "Tu peux dire « Salut ! » à un ami."],
  ])("%s: no break before a lowercase word or »", (language, sentence) => {
    expect(take(`${sentence} Next`, language)).toEqual([[sentence], "Next"]);
  });

  test.each(['"Yes."', "“Yes.”", "«Yes.»", "(Yes.)"])(
    "keeps the closing marks with the sentence: %s",
    (sentence) => {
      expect(take(`${sentence} Then`)).toEqual([[sentence], "Then"]);
    },
  );

  describe("abbreviations", () => {
    test.each<[LanguageCode, string]>([
      ["en", "We met Mr. Lee and Dr. Park on Oak St. to see Spain vs. Italy, i.e. the final."],
      ["es", "Vienen la Sra. Gil y el Dr. Sanz, p. ej. con Ud. también."],
      ["fr", "Mes voisins, p. ex. M. Petit et Mme. Roux, viennent ce soir."],
      ["de", "Am 3. Oktober kommen ca. zehn Gäste, z. B. Hr. Weber bzw. Dr. Roth."],
      ["it", "Vengono il Sig. Riva e il Dott. Galli, es. con la Sig.ra Neri ecc. per cena."],
      ["nl", "Er komen dhr. Smit en Mevr. Bos, bijv. om acht uur, met wijn enz. als cadeau."],
    ])("%s abbreviations don't end a sentence", (language, sentence) => {
      expect(take(`${sentence} Next`, language)).toEqual([[sentence], "Next"]);
    });

    test("single-letter initials don't end a sentence", () => {
      expect(take("J. K. Rowling wrote it. Yes")).toEqual([["J. K. Rowling wrote it."], "Yes"]);
    });

    test("a letter after an apostrophe isn't an initial", () => {
      expect(take("Non c'è. Peccato", "it")).toEqual([["Non c'è."], "Peccato"]);
    });

    test("a period after a number ends an English sentence", () => {
      expect(take("We met in 2019. Since then")).toEqual([["We met in 2019."], "Since then"]);
    });

    test("the Italian es. doesn't hold back Spanish", () => {
      expect(take("Así es. Vale", "es")).toEqual([["Así es."], "Vale"]);
    });
  });

  test("a reply gives the same sentences at any delta size", () => {
    const reply = "Oh, I love that! Dr. Smith said it's 3.5 hours away... Have you been?";
    const sentences = [
      "Oh, I love that!",
      "Dr. Smith said it's 3.5 hours away...",
      "Have you been?",
    ];

    expect(speak([reply], "en")).toEqual(sentences);
    for (let size = 1; size < reply.length; size += 1) {
      expect(speak(deltasOf(reply, size), "en")).toEqual(sentences);
    }
  });
});
