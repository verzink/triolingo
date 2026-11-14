"""Exports reference fixtures from the old Python pronunciation code.

reference.fixture.json has the phone scores, verdicts and results the old assess() gave for the
cases below, spoken with macOS `say`; packages/pronunciation/src/reference.test.ts checks the
TypeScript port against it. g2p.fixture.json has the phones the old code produced for each word in
g2p-words.txt, for apps/server/src/pronunciation/g2p-parity.test.ts.

Usage: python export.py --backend <old backend dir> --out <folder>
"""

from __future__ import annotations

import argparse
import importlib
import json
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from types import ModuleType
from typing import TYPE_CHECKING
from unittest.mock import patch

import numpy as np
import soundfile as sf

if TYPE_CHECKING:
    from app.analysis.pronunciation.align import PhoneScore
    from app.analysis.pronunciation.assess import _Scored
    from app.analysis.pronunciation.g2p import Phone
    from app.analysis.pronunciation.phoneme_model import PhonemeModel
    from app.analysis.transcribe import Word
    from app.analysis.turns import UserTurn

VOICE = "Samantha"
SAMPLE_RATE = 16000
SAMPLES_PER_MS = SAMPLE_RATE // 1000
WINDOW_MS = 10
SILENCE_RMS = 100.0
LEAD_MS = 500
PHRASE_PAUSE_MS = 1000
TURN_PAUSE_MS = 2000
TAIL_MS = 500
WORD_GAP_MS = 20
DEFAULT_CONFIDENCE = 0.98
DECIMALS = 3
CUTOFF = -10.0
FLOOR = -30
G2P_WORDS = Path(__file__).with_name("g2p-words.txt")


@dataclass(frozen=True)
class Phrase:
    words: str
    spoken: str = ""
    confidence: tuple[tuple[str, float], ...] = ()


LONG_TURN = (
    "Last summer my family rented a small house near the lake for two weeks. Every morning we went swimming "
    "before breakfast, and in the afternoon my father taught us how to fish. The weather was warm almost every "
    "day, so we cooked dinner outside and told stories by the fire every evening."
)
UNSURE = (("museum", 0.5), ("saturday", 0.2))
CASES: dict[str, list[list[Phrase]]] = {
    "native": [[Phrase("Could you tell me the way to the station?")]],
    "native, two turns": [[Phrase("The weather is nice today.")], [Phrase("We walk to the river.")]],
    "th as s and z": [[Phrase("I think this is good.", "I sink zis is good.")]],
    "w as v": [[Phrase("We went to the west coast.", "Ve vent to the vest coast.")]],
    "short i as ee": [[Phrase("I live in a big city.", "I leeve in a beeeg seetee.")]],
    "full vowels in weak syllables": [[Phrase("The photographer ate a banana.", "The foe toe graff er ate a bah nah nah.")]],
    "pause inside a turn": [[Phrase("My sister lives in Boston."), Phrase("She works there.")]],
    "filler and unsure words": [[Phrase("Um, I visit the museum on Saturday.", confidence=UNSURE)]],
    "long turn": [[Phrase(LONG_TURN)]],
}


class Recorder:
    def __init__(self, old: ModuleType, model: PhonemeModel) -> None:
        self.model = model
        self.vocab = model.vocab
        self.id_to_phone = model.id_to_phone
        self.blank = model.blank
        self.special = model.special
        self.release_gpu_memory = model.release_gpu_memory
        self.real_score_phones = old.score_phones
        self.real_judge = old._judge
        self.matrices: list[np.ndarray] = []
        self.scores: list[list[PhoneScore]] = []
        self.verdicts: list[tuple[_Scored, PhoneScore, str | None]] = []

    def log_probs(self, segment: np.ndarray) -> np.ndarray:
        rounded = np.round(self.model.log_probs(segment), DECIMALS)
        matrix = np.where(rounded < CUTOFF, FLOOR, rounded).astype(np.float32)
        self.matrices.append(matrix)
        return matrix

    def score_phones(
        self, log_probs: np.ndarray, tokens: list[int], spans: list[tuple[int, int]], ignore: set[int]
    ) -> list[PhoneScore]:
        scores = self.real_score_phones(log_probs, tokens, spans, ignore)
        self.scores.append(scores)
        return scores

    def judge(self, scored: _Scored, phone: Phone, score: PhoneScore, heard: str) -> str | None:
        verdict = self.real_judge(scored, phone, score, heard)
        self.verdicts.append((scored, score, verdict))
        return verdict


def ms(seconds: float) -> int:
    return round(seconds * 1000)


def silence(duration_ms: int) -> np.ndarray:
    return np.zeros(duration_ms * SAMPLES_PER_MS, dtype=np.int16)


def voiced(samples: np.ndarray) -> np.ndarray:
    window = WINDOW_MS * SAMPLES_PER_MS
    frames = samples[: len(samples) // window * window].reshape(-1, window).astype(np.float64)
    loud = np.flatnonzero(np.sqrt(np.mean(frames**2, axis=1)) > SILENCE_RMS)
    return samples[loud[0] * window : (loud[-1] + 1) * window]


def speak(text: str) -> np.ndarray:
    with tempfile.TemporaryDirectory() as folder:
        aiff, wav = Path(folder) / "phrase.aiff", Path(folder) / "phrase.wav"
        subprocess.run(["say", "-v", VOICE, "-o", aiff, text], check=True)
        subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEI16@{SAMPLE_RATE}", "-c", "1", aiff, wav], check=True)
        samples, _ = sf.read(wav, dtype="int16")
    return voiced(samples)


def spread(old: ModuleType, phrase: Phrase, start_ms: int, length_ms: int) -> list[Word]:
    tokens = phrase.words.split()
    step = (length_ms + WORD_GAP_MS) / len(tokens)
    confidence = dict(phrase.confidence)
    words = []
    for i, token in enumerate(tokens):
        text = token.strip(".,!?").lower()
        begin, end = start_ms + round(i * step), start_ms + round((i + 1) * step) - WORD_GAP_MS
        words.append(old.Word(text, token, begin / 1000, end / 1000, confidence.get(text, DEFAULT_CONFIDENCE)))
    return words


def session(old: ModuleType, phrases: list[list[Phrase]]) -> tuple[np.ndarray, list[UserTurn]]:
    pieces: list[np.ndarray] = []
    words: list[list[Word]] = [[] for _ in phrases]
    cursor = 0
    for t, turn in enumerate(phrases):
        for p, phrase in enumerate(turn):
            pause = PHRASE_PAUSE_MS if p else TURN_PAUSE_MS if t else LEAD_MS
            clip = speak(phrase.spoken or phrase.words)
            pieces += [silence(pause), clip]
            words[t] += spread(old, phrase, cursor + pause, len(clip) // SAMPLES_PER_MS)
            cursor += pause + len(clip) // SAMPLES_PER_MS
    turns = [old.UserTurn(t + 1, " ".join(w.display for w in ws), ws[0].start, ws[-1].end, ws) for t, ws in enumerate(words)]
    return np.concatenate([*pieces, silence(TAIL_MS)]), turns


def replay(old: ModuleType, model: PhonemeModel, samples: np.ndarray, turns: list[UserTurn]) -> tuple[Recorder, dict]:
    recorder = Recorder(old, model)
    with patch.multiple(
        old,
        get_model=lambda: recorder,
        score_phones=recorder.score_phones,
        _judge=recorder.judge,
        _pitch=lambda audio, turn: np.empty((0, 2)),
    ):
        return recorder, old.assess(samples.astype(np.float32) / 32768, turns)


def phones_of(old: ModuleType, vocab: dict[str, int], text: str) -> list[Phone]:
    return old.fit_to_vocab(old.word_phones(text), vocab)


def phone_pairs(phones: list[Phone]) -> list[list[str | int]]:
    return [[p.symbol, p.stress] for p in phones]


def place(turns: list[UserTurn], word: Word) -> tuple[int, int]:
    return next((t, w) for t, turn in enumerate(turns) for w, other in enumerate(turn.words) if other is word)


def word_fixture(word: Word, phones: list[Phone]) -> dict:
    heard = {"text": word.text, "display": word.display, "startMs": ms(word.start), "endMs": ms(word.end)}
    return heard | {"confidence": word.confidence, "filler": word.filler, "phones": phone_pairs(phones)}


def chunk_fixture(turns: list[UserTurn], words: list[Word], matrix: np.ndarray, pad_ms: int) -> dict:
    turn, first = place(turns, words[0])
    start, end = max(0, ms(words[0].start) - pad_ms), ms(words[-1].end) + pad_ms
    rows = [[[int(i), round(float(row[i]), DECIMALS)] for i in np.flatnonzero(row > FLOOR)] for row in matrix]
    where = {"turn": turn, "firstWord": first, "wordCount": len(words)}
    return where | {"startMs": start, "endMs": end, "frames": len(matrix), "rows": rows}


def score_fixture(t: int, w: int, phone: Phone, score: PhoneScore) -> dict:
    where = {"turn": t, "word": w, "symbol": phone.symbol, "stress": phone.stress, "start": score.start, "end": score.end}
    return where | {"expected": score.expected_lp, "rival": score.rival_id, "rivalLp": score.rival_lp}


def score_fixtures(
    turns: list[UserTurn], phones: list[list[list[Phone]]], chunks: list[list[Word]], scores: list[list[PhoneScore]]
) -> list[dict]:
    fixtures = []
    for chunk, chunk_scores in zip(chunks, scores, strict=True):
        expected = [(t, w, phone) for t, w in (place(turns, word) for word in chunk) for phone in phones[t][w]]
        fixtures += [score_fixture(*item, score) for item, score in zip(expected, chunk_scores, strict=True)]
    return fixtures


def verdict_fixture(turns: list[UserTurn], scored: _Scored, score: PhoneScore, verdict: str | None) -> dict:
    t, w = place(turns, scored.word)
    phone = next(i for i, other in enumerate(scored.scores) if other is score)
    return {"turn": t, "word": w, "phone": phone, "verdict": verdict}


def example(item: dict) -> dict:
    return {"word": item["word"], "startMs": ms(item["start"]), "endMs": ms(item["end"])}


def sound_fixture(pattern: dict) -> dict:
    return {key: pattern[key] for key in ("expected", "heard", "count")} | {"examples": list(map(example, pattern["examples"]))}


def result_fixture(result: dict) -> dict:
    return {
        "phonesChecked": result["phones_assessed"],
        "correctPct": result["phones_ok_pct"],
        "sounds": list(map(sound_fixture, result["patterns"])),
        "unreduced": [example(item) | {"stressed": item["stressed"]} for item in result["unreduced"]],
        "unclear": list(map(example, result["unclear"])),
    }


def case_fixture(old: ModuleType, vocab: dict[str, int], turns: list[UserTurn], recorder: Recorder, result: dict) -> dict:
    phones = [[phones_of(old, vocab, word.text) for word in turn.words] for turn in turns]
    chunks = [chunk for turn in turns for chunk in old._chunks(turn.words)]
    pad_ms = ms(old.PAD_S)
    return {
        "turns": [{"words": list(map(word_fixture, turn.words, turn_phones))} for turn, turn_phones in zip(turns, phones)],
        "chunks": [
            chunk_fixture(turns, chunk, matrix, pad_ms) for chunk, matrix in zip(chunks, recorder.matrices, strict=True)
        ],
        "scores": score_fixtures(turns, phones, chunks, recorder.scores),
        "verdicts": [verdict_fixture(turns, *verdict) for verdict in recorder.verdicts],
        "result": result_fixture(result),
    }


def run_case(old: ModuleType, model: PhonemeModel, name: str, phrases: list[list[Phrase]]) -> dict:
    samples, turns = session(old, phrases)
    recorder, result = replay(old, model, samples, turns)
    case = {"name": name} | case_fixture(old, model.vocab, turns, recorder, result)
    print(f"{name}: {len(case['chunks'])} chunks, {dumps(case['result'])}")
    return case


def dumps(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def write_g2p(path: Path, words: dict[str, list[list[str | int]]]) -> None:
    lines = [f"    {dumps(word)}: {dumps(phones)}" for word, phones in words.items()]
    path.write_text('{\n  "words": {\n' + ",\n".join(lines) + "\n  }\n}\n", encoding="utf-8")


def write_reference(path: Path, cases: list[dict]) -> None:
    lines = [f"    {dumps(case)}" for case in cases]
    path.write_text(f'{{\n  "floor": {FLOOR},\n  "cases": [\n' + ",\n".join(lines) + "\n  ]\n}\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Writes pronunciation reference fixtures from the old Python code.")
    parser.add_argument("--backend", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(args.backend.resolve()))
    old = importlib.import_module("app.analysis.pronunciation.assess")
    model = old.get_model()
    args.out.mkdir(parents=True, exist_ok=True)
    words = G2P_WORDS.read_text(encoding="utf-8").split()
    write_g2p(args.out / "g2p.fixture.json", {word: phone_pairs(phones_of(old, model.vocab, word)) for word in words})
    cases = [run_case(old, model, name, phrases) for name, phrases in CASES.items()]
    write_reference(args.out / "reference.fixture.json", cases)


if __name__ == "__main__":
    main()
