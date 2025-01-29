# 2. Run the phoneme model in the browser on WebGPU

Date: 2026-10-08

## Status

Accepted

## Context

After a conversation, triolingo checks English pronunciation on the device. A wav2vec2 model
trained on espeak-ng phones (facebook/wav2vec2-lv-60-espeak-cv-ft) turns audio into phone
probabilities every 20 ms, espeak-ng gives the expected phones for each word, and a CTC alignment
compares the two. The old Python app ran the model with PyTorch, and its fp32 output was our
reference. A spike compared three ONNX exports and four espeak-ng builds in Chrome 154 on an M4
Mac, headless but on the real GPU, using synthetic speech.

## Decision

- The model runs with onnxruntime-web 1.30 on the WebGPU execution provider inside a module
  Worker, one worker per analysis. We normalise the audio (zero mean, unit variance) and apply
  log-softmax ourselves; input and output are plain float32.
- We use `onnx/model_fp16.onnx` from onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX at revision
  c69750f, 632 MB, pinned by its sha256. A setup step downloads it once into the data directory,
  and our server serves it from localhost.
- Expected phones come from @echogarden/espeak-ng-emscripten 0.3.5, which can put a separator
  between phones, followed by the same parsing and vocabulary mapping as the old app.

What decided it:

- fp16 handles 10 s of audio in 248 ms (287 ms on the first run) and 30 s in 830 ms, and the
  session is ready in about 1 s. Against PyTorch fp32 the log-probabilities differ by 0.10–0.12 on
  average, the best phone agrees on 99.2–100% of frames, and 1 of 374 scored phones crossed a
  threshold, a borderline one.
- The 197 MB q4f16 export is no faster and four times less accurate. The sadda-speech fp16 export
  is as accurate but 1.7–2.3 times slower, because 24 of its nodes fall back to the CPU. fp32
  (1.26 GB) needs about 3 GB in the tab.
- espeak with phone separators matched the Python reference on 740 of 740 hand-picked words and
  19,999 of 20,000 random dictionary words. The npm `phonemizer` package returns IPA without phone
  breaks from an older espeak-ng and reached 89–91%; splitting the IPA from `ephone` reached
  97–99.7%.

## Consequences

- Pronunciation needs WebGPU with shader-f16. Without it the report has no pronunciation section;
  there is no CPU fallback. Only an Apple M4 was tested.
- `session.release()` frees GPU memory but not the WebAssembly heap (1.6 GB), so the app
  terminates the worker after each analysis.
- Chrome doesn't keep a 632 MB file in its HTTP cache, so every analysis reads it from localhost
  again (about 0.4 s). We don't rely on the cache.
- WebGPU's fp16 kernels make scores slightly less precise than the old app's (0.1 nat on
  average), so thresholds near the flag boundaries get rechecked during calibration.
- espeak-ng is GPL-3.0, like every build we tried, so the app ships GPL code. Its data covers every
  language (24 MB); an English-only build can come later.
- Changing the model file means a new revision, a new checksum and a new ADR.
