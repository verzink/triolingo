import type { LanguageCode } from "@triolingo/shared/languages";
import { expect, test } from "vitest";
import { takeSentences } from "./sentences";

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

test("takes the finished sentences off the front and keeps the rest", () => {
  expect(takeSentences("  Hi there!  How are you? I was just ", "en")).toEqual({
    sentences: ["Hi there!", "How are you?"],
    rest: "I was just ",
  });
});

test("an ending waits for the next word, so a number like 3.5 stays whole", () => {
  expect(takeSentences("It takes 3.", "en")).toEqual({ sentences: [], rest: "It takes 3." });
  expect(takeSentences("It takes 3. ", "en")).toEqual({ sentences: [], rest: "It takes 3. " });
  expect(takeSentences("It takes 3.5 hours. Wow", "en")).toEqual({
    sentences: ["It takes 3.5 hours."],
    rest: "Wow",
  });
});

test("a run of marks is one ending", () => {
  expect(takeSentences("Really?! Well... Maybe… Sure", "en")).toEqual({
    sentences: ["Really?!", "Well...", "Maybe…"],
    rest: "Sure",
  });
});

test.each<[LanguageCode, string]>([
  ["en", `You can say "What's up?" when you meet a friend.`],
  ["es", "Bueno... no sé, la verdad."],
  ["fr", "Tu peux dire « Salut ! » à un ami."],
])("in %s, an ending before a lowercase word or » keeps %j whole", (language, sentence) => {
  expect(takeSentences(`${sentence} Next`, language)).toEqual({
    sentences: [sentence],
    rest: "Next",
  });
});

test.each([
  '"Yes."',
  "'Yes.'",
  "“Yes.”",
  "‘Yes.’",
  "«Yes.»",
  "„Yes.“",
  "‚Yes.‘",
  "»Yes.«",
  "(Yes.)",
  "[Yes.]",
])("the closing marks of %s stay with its sentence", (sentence) => {
  expect(takeSentences(`${sentence} Then`, "en")).toEqual({
    sentences: [sentence],
    rest: "Then",
  });
});

test("a line break ends a sentence and blank lines add nothing", () => {
  expect(takeSentences("Hi\n\nHow are you\nI", "en")).toEqual({
    sentences: ["Hi", "How are you"],
    rest: "I",
  });
});

test.each<[LanguageCode, string]>([
  [
    "en",
    "We met Mr. and Mrs. Lee, Ms. Kim, Dr. Park etc. on Oak St. to watch a game, e.g. Spain vs. Italy, i.e. the final.",
  ],
  [
    "es",
    "Vienen mis vecinos, p. ej. la Sra. Gil, la Srta. Paz, el Sr. Ruiz, la Dra. Mora y el Dr. Sanz, y espero que Ud. y Uds. también.",
  ],
  ["fr", "Mes voisins, p. ex. M. Petit, Mme. Roux, Mlle. Blanc et le Dr. Fabre, viennent ce soir."],
  [
    "de",
    "Am 3. Oktober kommen ca. zehn Gäste, z. B. Hr. Weber, Fr. Lang bzw. Dr. Roth usw., d. h. die Nachbarn.",
  ],
  ["it", "Vengono i vicini, es. la Sig.ra Neri, il Sig. Riva, il Dott. Galli ecc. per cena."],
  [
    "nl",
    "Er komen o.a. dhr. Smit en Mevr. Bos, bijv. om acht uur, d.w.z. vroeg, met wijn enz. als cadeau.",
  ],
])("%s abbreviations don't end a sentence", (language, sentence) => {
  expect(takeSentences(`${sentence} Next`, language)).toEqual({
    sentences: [sentence],
    rest: "Next",
  });
});

test("single-letter initials don't end a sentence", () => {
  expect(takeSentences("J. K. Rowling wrote it. Yes", "en")).toEqual({
    sentences: ["J. K. Rowling wrote it."],
    rest: "Yes",
  });
});

test("a word that ends in one letter after an apostrophe is not an initial", () => {
  expect(takeSentences("Non c'è. Peccato", "it")).toEqual({
    sentences: ["Non c'è."],
    rest: "Peccato",
  });
});

test("a period after a number ends a sentence, except for a German ordinal", () => {
  expect(takeSentences("We met in 2019. Since then", "en")).toEqual({
    sentences: ["We met in 2019."],
    rest: "Since then",
  });
  expect(takeSentences("Wir sehen uns am 3. Oktober. Super", "de")).toEqual({
    sentences: ["Wir sehen uns am 3. Oktober."],
    rest: "Super",
  });
});

test("an abbreviation only holds back its own language", () => {
  expect(takeSentences("Así es. Vale", "es")).toEqual({ sentences: ["Así es."], rest: "Vale" });
});

test.each<[LanguageCode, string, string[]]>([
  [
    "en",
    "Oh, I love that! Dr. Smith said it's 3.5 hours away... Have you been?",
    ["Oh, I love that!", "Dr. Smith said it's 3.5 hours away...", "Have you been?"],
  ],
  [
    "es",
    "¡Qué bien! La Sra. López siempre dice: «¡Hay que ir!» ¿Cuándo vas?",
    ["¡Qué bien!", "La Sra. López siempre dice: «¡Hay que ir!»", "¿Cuándo vas?"],
  ],
  [
    "fr",
    "Ah, super ! M. Dupont y va souvent, p. ex. en été. Et toi, tu y vas quand ?",
    ["Ah, super !", "M. Dupont y va souvent, p. ex. en été.", "Et toi, tu y vas quand ?"],
  ],
  [
    "de",
    "Toll! Am 3. Oktober gibt es dort z. B. ein Fest. Warst du schon mal da?",
    ["Toll!", "Am 3. Oktober gibt es dort z. B. ein Fest.", "Warst du schon mal da?"],
  ],
  [
    "it",
    "Che bello! Il Dott. Bianchi dice che è stupendo. Ci sei mai stato?",
    ["Che bello!", "Il Dott. Bianchi dice che è stupendo.", "Ci sei mai stato?"],
  ],
  [
    "nl",
    "Leuk!\nDhr. Jansen gaat er bijv. elk jaar heen. Ga jij ook?",
    ["Leuk!", "Dhr. Jansen gaat er bijv. elk jaar heen.", "Ga jij ook?"],
  ],
])(
  "the %s reply streamed in deltas of any size gives the same sentences as the whole text",
  (language, reply, sentences) => {
    expect(speak([reply], language)).toEqual(sentences);
    for (let size = 1; size < reply.length; size += 1) {
      expect(speak(deltasOf(reply, size), language)).toEqual(sentences);
    }
  },
);
