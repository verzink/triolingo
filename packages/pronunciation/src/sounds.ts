export function soundKey(expected: string, heard: string): string {
  return `${expected}>${heard}`;
}

const names = new Map([
  ["θ", "th as in think"],
  ["ð", "th as in this"],
  ["w", "w as in want"],
  ["v", "v as in very"],
  ["h", "h as in house"],
  ["ɹ", "r as in right"],
  ["ŋ", "ng as in sing"],
  ["ɪ", "short i as in sit"],
  ["iː", "long ee as in see"],
  ["æ", "a as in cat"],
  ["ɛ", "e as in bed"],
  ["ʌ", "u as in cup"],
  ["ɑː", "a as in father"],
  ["ɔ", "o as in long"],
  ["ɔː", "aw as in thought"],
  ["ʊ", "short oo as in book"],
  ["uː", "long oo as in food"],
  ["oʊ", "o as in go"],
  ["eɪ", "ay as in day"],
  ["aɪ", "i as in my"],
  ["aʊ", "ow as in now"],
  ["ɜː", "ir as in bird"],
  ["ɑːɹ", "ar as in car"],
  ["ɔːɹ", "or as in short"],
  ["ɛɹ", "air as in hair"],
  ["ɪɹ", "ear as in hear"],
  ["ʊɹ", "ure as in sure"],
  ["ɔɪ", "oy as in boy"],
  ["aɪɚ", "ire as in fire"],
  ["aɪə", "ie as in quiet"],
  ["iə", "ea as in idea"],
  ["d", "d as in bed"],
  ["z", "z as in his"],
  ["b", "b as in job"],
  ["ɡ", "g as in dog"],
  ["dʒ", "j as in job"],
  ["tʃ", "ch as in chair"],
  ["ʃ", "sh as in she"],
  ["ʒ", "s as in usually"],
  ["j", "y as in yes"],
  ["ɾ", "t as in water"],
  ["ʔ", "t as in button"],
  ["n̩", "n as in button"],
]);

const heardNames = new Map([
  ["x", "a throaty h"],
  ["r", "a rolled r"],
  ["ɾ", "a tapped r"],
  ["ʔ", "a catch in the throat"],
  ["n̩", "n"],
  ["s", "s"],
  ["z", "z"],
  ["t", "t"],
  ["d", "d"],
  ["f", "f"],
  ["v", "v"],
  ["w", "w"],
  ["i", "a tight ee"],
  ["e", "a flat e"],
  ["o", "a flat o"],
  ["a", "an open a"],
  ["u", "a tight oo"],
]);

const tips = new Map([
  [
    soundKey("θ", "s"),
    "Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth.",
  ],
  [
    soundKey("θ", "t"),
    "Let the air flow: rest the tip of your tongue between your teeth instead of tapping the ridge behind them.",
  ],
  [
    soundKey("θ", "f"),
    "It's the tongue, not the lip: rest the tip of your tongue between your teeth and keep your lower lip relaxed.",
  ],
  [
    soundKey("ð", "z"),
    "Like the th in think, but with your voice on: tongue between the teeth, and you should feel it buzz.",
  ],
  [
    soundKey("ð", "d"),
    "Keep the tip of your tongue between your teeth and let the sound flow instead of tapping the ridge behind them.",
  ],
  [
    soundKey("w", "v"),
    "Round your lips as if to whistle, then open them. Your teeth shouldn't touch your lip.",
  ],
  [soundKey("v", "w"), "Rest your top teeth lightly on your lower lip and keep the sound buzzing."],
  [soundKey("h", "x"), "English h is just a soft breath, with no friction in the throat."],
  [soundKey("ɹ", "r"), "Don't roll it: pull the tip of your tongue back so it touches nothing."],
  [
    soundKey("ɹ", "ɾ"),
    "Don't tap the roof of your mouth: pull the tip of your tongue back and let the sound glide.",
  ],
  [soundKey("ɪ", "iː"), "Keep it short and relaxed: sit, not seat."],
  [soundKey("ɪ", "i"), "Keep it short and relaxed: sit, not seat."],
  [soundKey("iː", "ɪ"), "Make it long and tense, with spread lips: seat, not sit."],
  [soundKey("ʊ", "u"), "Keep it short and relaxed: full, not fool."],
  [soundKey("æ", "ɛ"), "Drop your jaw and open your mouth wider: bad, not bed."],
  [soundKey("æ", "e"), "Drop your jaw and open your mouth wider: bad, not bed."],
  [
    soundKey("ŋ", "n"),
    "Lift the back of your tongue against the soft palate, as at the end of sing.",
  ],
  [soundKey("oʊ", "o"), "Glide from o towards oo: go, no, so."],
  [soundKey("eɪ", "e"), "Glide from e towards ee: day, make."],
  [soundKey("d", "t"), "Keep your voice on to the end of the word: bed, not bet."],
  [soundKey("z", "s"), "Keep your voice on to the end of the word: his, dogs."],
  [soundKey("b", "p"), "Keep your voice on to the end of the word: job, not jop."],
  [soundKey("ɡ", "k"), "Keep your voice on to the end of the word: dog, not dock."],
  [soundKey("v", "f"), "Keep your voice on to the end of the word: have, love."],
]);

const highImpact = new Set([
  soundKey("ɪ", "iː"),
  soundKey("ɪ", "i"),
  soundKey("iː", "ɪ"),
  soundKey("æ", "ɛ"),
  soundKey("æ", "e"),
  soundKey("θ", "s"),
  soundKey("θ", "t"),
  soundKey("θ", "f"),
  soundKey("ð", "z"),
  soundKey("ð", "d"),
  soundKey("w", "v"),
  soundKey("v", "w"),
  soundKey("d", "t"),
  soundKey("z", "s"),
  soundKey("ŋ", "n"),
]);

export function isHighImpact(expected: string, heard: string): boolean {
  return highImpact.has(soundKey(expected, heard));
}

export function soundTitle(expected: string, heard: string): string {
  const heardName = heardNames.get(heard) ?? names.get(heard) ?? heard;
  return `${names.get(expected) ?? expected} sounds like ${heardName}`;
}

export function soundTip(expected: string, heard: string): string | null {
  return tips.get(soundKey(expected, heard)) ?? null;
}
