# 3. Calibrate the pronunciation thresholds on synthetic speech

Date: 2026-10-31

## Status

Accepted

## Context

The pronunciation check judges each expected phone by its margin: the log-probability of the
expected phone minus that of its strongest rival. We took the limits from the old Python app. A
consonant is flagged at a margin of -2 or below and a stressed vowel at -2.5, both only when the
rival has a probability of at least 0.15. A full vowel in a weak syllable counts as unreduced at
-2.5 with a rival of at least 0.3. A sound is reported when it comes up twice, or once for a
high-impact pair at -5 or below. The old app used these limits with PyTorch fp32, and ADR-0002
planned to recheck them on real recordings. We can't use real learners' recordings yet, so we made
a golden set from synthetic speech:

- Three American voices: Samantha from macOS `say`, and Thalia and Arcas from Deepgram Aura-2
  (aura-2-thalia-en and aura-2-arcas-en).
- Eight native sentences and eight accent imitations for each voice, 48 recordings in all. An
  imitation spells the substitution into real words, so the voice really says it: "I sink sree is
  enough." for "I think three is enough." The imitations carry 72 labels, each a word with the
  expected phone and the one spoken instead: θ>s, ð>z, w>v, ɪ>iː, æ>ɛ, d>t, z>s and ŋ>n.
- Each clip is 16 kHz mono, trimmed to its voiced part, with 500 ms of silence on both sides. The
  words get even timings rather than transcribed ones, so every sentence is one speech chunk.
- The Aura clips came to 1,240 characters, a few cents.

Every recording went through the old Python app (fp32) and through our own path in Chrome (fp16 on
the GPU), with the same audio and word timings. Chrome 156 ran on an Apple M4 (Metal,
shader-f16): the model session was ready in 1.4 s, and the 48 checks took 3.9 s in all, 55–261 ms
each. The two runs agree closely:

- espeak-ng gives identical phones on all 48 recordings, and the chunk ranges and frame counts are
  identical too (5,781 frames).
- The best phone per frame agrees on 99.76% of frames; the lowest recording is at 97.7%.
- Phone margins differ by 0.07 on average; on the judged phones, by 0.06 and at most 2.21.
- Pooled correct share: natives 98.9% in Chrome and 99.0% in Python, imitations 84.9% and 84.6%.
- Two verdicts flip, both single phones near a limit: Samantha's "sat" æ (-2.46 vs -2.51, at the
  old vowel limit) and Arcas's "anything" ɛ (-2.80 vs -1.72).

We set four targets and measure them on the Chrome scores, since that's what the app runs: natives
come out at least 96% correct, pooled; no native recording reports a sound; no imitation reports a
sound it wasn't labelled with; and at least 80% of the labelled substitutions get flagged. The
third one is strict on purpose. The set has no unlabelled report at all, and a softer version
(no unlabelled sound in two or more recordings) wouldn't notice a looser report rule.

With the old limits the first three held with room to spare: natives 98.9% (602/609), no native
report (7 single flags, such as "question" s>ʃ twice and "brother" b>ɡ), and no unlabelled sound
reported at all. Only 39 of the 72 labels were flagged (0.54). But in 20 labelled spots both models
heard the expected phone. For example, "neat a" came out with a flapped t, which sounds like the d
of "need", in every voice; "hiss" was still heard as "his" in every voice; and all four of Thalia's
æ words kept their æ. One more is an accepted American variant (Arcas's "bed", with the d heard as
a flap). So no thresholds can flag more than 51 of the 72 labels (0.71). We count recall on the 52
labels the model hears as another phone instead (Chrome margin below 0, the flapped "bed"
included): 39/52 (0.75) with the old limits.

## Decision

We move the stressed-vowel limit from -2.5 to -2, where the consonant limit already was, so one
limit now covers every sound. Everything else stays as the old app had it: a rival of at least
0.15 and the report rule. The weak-syllable rule keeps -2.5, now as its own constant.

| Target                                     | Goal  | Vowel -2.5   | Vowel -2     |
| ------------------------------------------ | ----- | ------------ | ------------ |
| Natives correct, pooled                    | ≥ 96% | 98.9%        | 98.9%        |
| Native recordings that report a sound      | 0     | 0            | 0            |
| Imitations that report an unlabelled sound | 0     | 0            | 0            |
| Flagged, of the 52 heard as another phone  | ≥ 0.8 | 39/52 (0.75) | 43/52 (0.83) |
| Flagged, of all 72 labels                  |       | 39/72 (0.54) | 43/72 (0.60) |

The four new catches are real substitutions that fell just short of the old limit: Samantha's
"sit" ɪ>iː (-2.18), Arcas's "sit" (-2.42) and "still" ɪ>eː (-2.43), and Samantha's "sat" æ>ɛ
(-2.46). Of all 72 labels we now flag θ>s 5/6, ð>z 3/9, w>v 9/9, ɪ>iː 9/9, æ>ɛ 3/12, d>t 3/9,
z>s 3/9 and ŋ>n 8/9; by voice, Samantha 12/24, Thalia 17/24 and Arcas 14/24.

Natives don't move (the same 7 single flags, no report), the imitations keep their 13 unlabelled
single flags, and still no unlabelled sound is reported. Only three recordings change at all
(samantha-i4, samantha-i5 and arcas-i4), and parity gets better: one flip is left (Arcas's
"anything", a single native flag), and both runs report the same sounds on all 48 (Samantha's
"sat" now makes æ>ɛ a reported pair on both).

Why this step and no bigger one:

- It's the smallest step on the grid we tried (margins in steps of 0.5) that reaches 0.8. A vowel
  limit of -2.4 would just reach it too (42/52), but -2 also takes Samantha's "sit" (-2.18), leaves
  one label of room and matches the consonant limit. Consonants at -1.5 give 0.77 and at -1 give
  0.79, each with one more native flag, and a lower minimum rival probability adds nothing.
- All 125 combinations of the three limits we tried keep the synthetic natives clean (98.4–99.5%),
  so the native targets don't hold us back here. But synthetic natives are cleaner than people,
  and the looser combinations add native flags (9–10 instead of 7) and unlabelled flags (15–17
  instead of 13).
- The set has no labels for weak syllables, and moving that limit changed nothing, so the unreduced
  rule keeps the old app's limit, which the old app measured against native speech.

In the old app's reference set (9 cases), the new limit moves exactly one verdict. In "full vowels
in weak syllables", the stressed ɑː of "photographer" (margin -2.24, heard as oʊ with p 0.42) goes
from "ok" to "sound". That case was spoken as "The foe toe graff er ate a bah nah nah.", so the
vowel really was oʊ and the new flag is right. The case now comes out 78.6% correct (11/14)
instead of 85.7%, still reports no sound (a single flag, and the pair isn't high impact), and ɑː is
no longer among its clean phones.

What this set can't tell us:

- 20 labelled spots came out as the expected phone, so recall on all 72 labels can't go above 0.71.
- Synthetic natives are cleaner than people, so the native targets are easier to meet here.
- There are no labels for weak syllables, so the unreduced limit isn't calibrated at all.
- All three voices are American.

## Consequences

- `packages/pronunciation/src/golden.fixture.json` keeps the Chrome phone scores of the 48
  recordings with their words, phones and labels, about 88 KB. It has no audio and no frame
  log-probabilities, because the thresholds only ever see the scores. The log-probabilities are
  rounded to 4 decimals, which changes no verdict and no result.
- `golden.test.ts` checks the four targets on that fixture, so a rule change has to keep them. With
  the old vowel limit, the recall test fails.
- The reference test still checks the old app's verdicts and results, and lists the verdicts we
  moved on purpose: the one the new limit moved, and the one in the update below.
- The recordings and the tools that made them stay out of the repo: they need paid speech, the
  632 MB model and a GPU.
- These limits come from synthetic speech only. We should recheck them on real learners'
  recordings once we can use them. ADR-0002 expected that recheck, and it hasn't happened yet.

## Update, 2026-11-12

espeak-ng's US English expects a flap (ɾ) for the t of water, better, thirty and city (27 of the
740 words in the G2P test) and a glottal stop (ʔ) for the t of button, certain and written. Many
Americans say them that way, but a clear t is just as right: it's careful American speech and the
usual t in other accents, and a d is close to what the flap sounds like. The check flagged that t
anyway, as "ɾ sounds like t", and reported it once it came up twice. A clear t (or a d) now counts
as right where espeak-ng expects the flap, and a clear t where it expects the glottal stop. The
old app already accepted the other direction, a flap or a glottal stop where espeak-ng expects a
t, so the variant now works both ways.

In the reference set this moves one more verdict: in "short i as ee", the flap of "city" (heard as
t with p 0.78, margin -2.28) goes from "sound" to "ok", and the case comes out 80% correct (8/10)
instead of 70%. The golden set doesn't change: its nine flaps (better, city and hospital in every
voice) were said as flaps and already counted as right.

The flap and the glottal stop now count for each other too, so all three ways of saying that t
are right wherever espeak-ng expects one of the others. The same goes for the n after it:
espeak-ng expects a syllabic n (n̩) in button, certain and written and a plain n in garden or
lesson, but whether an n gets a syllable of its own depends on how quickly someone speaks, so
either now counts for the other. Neither set has a phone like these, so no number moves.

espeak-ng's US English also writes the vowel of thought, talk, walk, all and water as ɔː and the
vowel of long, often and cough as ɔ. For Americans that's one vowel, and many say it like the a of
father (the cot-caught merger). The old app accepted the father vowel only for ɔ, so Thalia's
"walking", its ɔː heard as ɑː (p 0.68, margin -2.79), was one of the seven single native flags in
the golden set. Now ɔ and ɔː count for each other, and ɔː may sound like the a of father (ɑː or
ɑ) just as ɔ could, but not like the u of cup: caught and cut are different words. This moves
exactly one verdict in either set, that "walking", in both runs (Python had it at -2.74): natives
now come out 99.0% correct (603/609) instead of 98.9% (602/609), with six single flags. The
imitations, the recall (43/52) and the reference set don't change: the reference set's ɔː words
(walk, small, taught, almost) were already right, and its ɔ in "Boston" was already accepted.
