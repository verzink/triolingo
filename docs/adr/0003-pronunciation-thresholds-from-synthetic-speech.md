# 3. Calibrate the pronunciation thresholds on synthetic speech

Date: 2026-10-31

## Status

Accepted. [ADR-0004](0004-accept-american-variants.md) later allowed more American variants.

## Context

The check judges each expected phone by its margin, its log-probability minus that of its strongest
rival. The old Python app flagged a consonant at a margin of -2 or below and a stressed vowel at
-2.5, both only when the rival had a probability of at least 0.15. Full vowels in weak syllables had
their own limit, -2.5 with a rival of at least 0.3. A flagged sound is reported when it comes up
twice, or once for a high-impact pair at -5 or below. [ADR-0002](0002-phoneme-model-on-webgpu.md)
planned to recheck these limits on real recordings, and none are available yet.

The recheck uses a golden set of synthetic speech instead. Three American voices (Samantha from
macOS `say`, Thalia and Arcas from Deepgram Aura-2) each read eight native sentences and eight
accent imitations, 48 recordings in all. To make the voice really say a substitution, an imitation
spells it into real words, like "I sink sree is enough." for "I think three is enough." The
imitations carry 72 labels, each a word with the expected phone and the one spoken instead, such as
θ>s or w>v.

Chrome 156 (fp16 on WebGPU) and the old app (PyTorch fp32) agree on the best phone in 99.76% of
frames, and only two verdicts differ. The targets below are measured on the Chrome scores.

With the old limits the first three targets held easily, but only 39 of the 72 labels were flagged.
In 20 labeled spots both models heard the expected phone anyway, and one more (Arcas's flapped
"bed") is an accepted American variant. Recall is counted only on the 52 labels the model hears as
another phone, and at most 51 of those can be flagged.

## Decision

The stressed-vowel limit moves from -2.5 to -2, where the consonant limit already was. One limit
now covers every sound. The minimum rival probability and the report rule stay as they were. The
set has no labels for weak syllables, and their rule keeps -2.5.

| Target                                    | Goal  | Vowel -2.5   | Vowel -2     |
| ----------------------------------------- | ----- | ------------ | ------------ |
| Natives correct, pooled                   | ≥ 96% | 98.9%        | 98.9%        |
| Native recordings that report a sound     | 0     | 0            | 0            |
| Imitations that report an unlabeled sound | 0     | 0            | 0            |
| Flagged, of the 52 heard as another phone | ≥ 0.8 | 39/52 (0.75) | 43/52 (0.83) |
| Flagged, of all 72 labels                 |       | 39/72 (0.54) | 43/72 (0.60) |

The four new catches (two "sit"s, a "still" and a "sat") are real substitutions that fell just
short of the old limit. Natives don't move, and parity improves to a single flip.

A limit of -2 is the smallest step on the tried grid (steps of 0.5) that reaches 0.8. A vowel limit
of -2.4 would just reach it as well (42/52), but -2 leaves one label of room and matches the
consonant limit. Moving the consonant limit instead gets 0.79 at best, with an extra native flag.
Looser combinations add single flags on natives and imitations, and real people are messier than
synthetic voices.

In the old app's reference set (9 cases) the new limit moves one verdict. The stressed ɑː of
"photographer" is now flagged as oʊ, which is correct for a case spoken as "The foe toe graff er
ate a bah nah nah."

## Consequences

- `packages/pronunciation/src/golden.fixture.json` keeps the Chrome phone scores of the 48
  recordings with their words, phones and labels (about 88 KB), but no audio.
- `golden.test.ts` checks the four targets on that fixture, and with the old vowel limit its recall
  test fails.
- The reference test still checks the old app's verdicts and lists the ones that differ on purpose.
- The recordings and the tools that made them stay out of the repo. The tools need paid speech and
  a GPU.
- The limits rest on synthetic American speech only and still need a recheck on real learners'
  recordings.
