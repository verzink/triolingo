export type LogProbs = { values: Float32Array; frames: number; classes: number };

export type Span = { start: number; end: number };

export type PhoneScore = Span & { expectedLp: number; rivalId: number; rivalLp: number };

type Options = readonly [stay: number, advance: number, skip: number];

type Step = 0 | 1 | 2;

const impossible = -1e9;

export function ctcAlign(
  logProbs: LogProbs,
  tokens: readonly number[],
  blank: number,
): Span[] | null {
  if (
    tokens.length === 0 ||
    logProbs.frames < tokens.length ||
    !logProbs.values.every(Number.isFinite)
  ) {
    return null;
  }
  const labels = [blank, ...tokens.flatMap((token) => [token, blank])];
  const path = bestPath(logProbs, labels, blank);
  if (path === null) {
    return null;
  }
  const spikes = tokens.map((_, index) => ({
    start: path.indexOf(2 * index + 1),
    end: path.lastIndexOf(2 * index + 1) + 1,
  }));
  return spikes.some((spike) => spike.start < 0) ? null : splitFrames(spikes, logProbs.frames);
}

function bestPath(logProbs: LogProbs, labels: readonly number[], blank: number): Int32Array | null {
  const { scores, steps } = forward(logProbs, labels, blank);
  const last = labels.length - 1;
  let state = valueAt(scores, last) >= valueAt(scores, last - 1) ? last : last - 1;
  if (valueAt(scores, state) < impossible / 2) {
    return null;
  }
  const path = new Int32Array(logProbs.frames);
  for (let frame = logProbs.frames - 1; frame >= 0; frame -= 1) {
    path[frame] = state;
    state -= valueAt(steps, frame * labels.length + state);
  }
  return path;
}

function forward({ values, frames, classes }: LogProbs, labels: readonly number[], blank: number) {
  const canSkip = labels.map(
    (label, state) => state >= 2 && label !== blank && label !== labels[state - 2],
  );
  const steps = new Uint8Array(frames * labels.length);
  let scores = labels.map((label, state) => (state < 2 ? valueAt(values, label) : impossible));
  for (let frame = 1; frame < frames; frame += 1) {
    const previous = scores;
    scores = labels.map((label, state) => {
      const options: Options = [
        valueAt(previous, state),
        state > 0 ? valueAt(previous, state - 1) : impossible,
        canSkip[state] ? valueAt(previous, state - 2) : impossible,
      ];
      const step = bestStep(options);
      steps[frame * labels.length + state] = step;
      return options[step] + valueAt(values, frame * classes + label);
    });
  }
  return { scores, steps };
}

function bestStep([stay, advance, skip]: Options): Step {
  if (stay >= advance && stay >= skip) {
    return 0;
  }
  return advance >= skip ? 1 : 2;
}

function splitFrames(spikes: readonly Span[], frames: number): Span[] {
  const starts = spikes.map((spike, index) => {
    const before = spikes[index - 1];
    return before === undefined ? 0 : Math.floor((before.end + spike.start) / 2);
  });
  return starts.map((start, index) => ({ start, end: starts[index + 1] ?? frames }));
}

export function scorePhones(
  logProbs: LogProbs,
  tokens: readonly number[],
  spans: readonly Span[],
  ignore: ReadonlySet<number>,
): PhoneScore[] {
  return tokens.flatMap((token, index) => {
    const span = spans[index];
    return span === undefined ? [] : [scorePhone(logProbs, token, span, ignore)];
  });
}

function scorePhone(
  logProbs: LogProbs,
  token: number,
  span: Span,
  ignore: ReadonlySet<number>,
): PhoneScore {
  const peaks = peaksIn(logProbs, span);
  const rivals = peaks.map((peak, id) => (id === token || ignore.has(id) ? impossible : peak));
  const rivalId = firstMax(rivals);
  return {
    start: span.start,
    end: span.end,
    expectedLp: valueAt(peaks, token),
    rivalId,
    rivalLp: valueAt(rivals, rivalId),
  };
}

function peaksIn({ values, classes }: LogProbs, { start, end }: Span): Float32Array {
  const peaks = values.slice(start * classes, (start + 1) * classes);
  for (let frame = start + 1; frame < end; frame += 1) {
    peaks.forEach((peak, id) => {
      peaks[id] = Math.max(peak, valueAt(values, frame * classes + id));
    });
  }
  return peaks;
}

function firstMax(values: Float32Array): number {
  return values.reduce((best, value, index) => (value > valueAt(values, best) ? index : best), 0);
}

export function margin(score: PhoneScore): number {
  return score.expectedLp - score.rivalLp;
}

function valueAt(values: ArrayLike<number>, index: number): number {
  return values[index] ?? Number.NaN;
}
