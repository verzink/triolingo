# 4. Accept American variants of t, n and the THOUGHT vowel

Date: 2026-11-12

## Status

Accepted

## Context

The check compares what it hears with the phones espeak-ng's US English expects. For a few sounds
that's only one of several normal American pronunciations.

espeak-ng expects a flap (ɾ) for the t of water, better, thirty and city (27 of the 740 words in the
G2P test) and a glottal stop (ʔ) for the t of button, certain and written. Many Americans say them
that way, but a clear t is just as right. It's careful American speech and the usual t in other
accents, and a d is close to what the flap sounds like. The old app accepted a flap or a glottal
stop where espeak-ng expects a t. The other way around, the check reported "ɾ sounds like t" once it
came up twice.

The n after it is similar. espeak-ng expects a syllabic n (n̩) in button, certain and written and a
plain n in garden or lesson, but whether an n gets its own syllable depends on how quickly someone
speaks.

espeak-ng also writes ɔː for the vowel of thought, talk, walk, all and water and ɔ for long, often
and cough. For Americans that's one vowel, and many say it like the a of father (the cot-caught
merger). The old app accepted the father vowel only for ɔ. That made Thalia's "walking" (ɔː heard
as ɑː, margin -2.79) one of the seven single native flags in the golden set of
[ADR-0003](0003-pronunciation-thresholds-from-synthetic-speech.md).

## Decision

- A clear t or a d counts as right where espeak-ng expects a flap, and a clear t where it expects a
  glottal stop. The flap and the glottal stop count for each other too.
- A syllabic n and a plain n are interchangeable.
- ɔ and ɔː count for each other, and ɔː may sound like the a of father (ɑː or ɑ), as ɔ already
  could. It may not sound like the u of cup, because caught and cut are different words.

The accepted pairs are in `packages/pronunciation/src/judge.ts`, and `judge.test.ts` covers each
one.

## Consequences

- A second verdict in the old app's reference set now differs on purpose. In "short i as ee", the
  flap of "city" (heard as t, margin -2.28) is now right, and the case comes out 80% correct (8/10)
  instead of 70%.
- The golden set's nine flaps (better, city and hospital in every voice) were said as flaps and
  already counted as right, so the t and n changes move no golden number.
- Thalia's "walking" is no longer flagged in either run. Natives now come out 99.0% correct
  (603/609) with six single flags. The imitations, the recall (43/52) and the reference set don't
  change, because the reference set's ɔː words (walk, small, taught, almost) were already right.
