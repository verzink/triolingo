# 2. Run the phoneme model in the browser on WebGPU

Date: 2026-10-08

## Status

Accepted

## Context

After a conversation, triolingo checks English pronunciation on the device. A wav2vec2 model
trained on espeak-ng phones (facebook/wav2vec2-lv-60-espeak-cv-ft) turns audio into phone
probabilities every 20 ms, espeak-ng gives the expected phones for each word, and a CTC alignment
compares the two. The old Python app ran the model with PyTorch, and its fp32 output was our
reference. A spike compared three ONNX exports, plus fp32 as a check, and four espeak-ng builds in
Chrome 154 on an M4 Mac, headless but on the real GPU, using synthetic speech.

## Decision

- The model runs with onnxruntime-web 1.30 on the WebGPU execution provider inside a module
  Worker, one worker per analysis. We call onnxruntime-web directly rather than through
  Transformers.js: we only need raw logits for our own alignment, and Transformers.js would add
  processors, pipelines and its own download cache on top of the same runtime. So we normalise the
  audio (zero mean, unit variance) and apply log-softmax ourselves.
- We use `onnx/model_fp16.onnx` from onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX at revision
  c69750f, 632 MB, pinned by its sha256. A setup step downloads it once into the data directory,
  and our server serves it from localhost.
- Expected phones come from @echogarden/espeak-ng-emscripten 0.3.5, which can put a separator
  between phones; we parse the result and map it to the model's vocabulary as the old app did.

What decided it:

- fp16 handles 10 s of audio in 248 ms (287 ms on the first run) and 30 s in 830 ms, and the
  session is ready in about 1 s. Against PyTorch fp32 the log-probabilities differ by 0.10–0.12 on
  average, the best phone agrees on 99.2–100% of frames, and 1 of 374 scored phones changed its
  flag, one that sat right at the threshold.
- The q4f16 export is a third of the size and the tab needs 0.7 GB instead of 1.6 GB, but it is no
  faster and its errors are about four times larger. The sadda-speech fp16 export is as accurate
  but 1.7–2.3 times slower, because 24 of its nodes fall back to the CPU. fp32 matches PyTorch
  almost exactly but is 1.6–1.7 times slower and needs about 3 GB in the tab, near WebAssembly's
  4 GB limit.
- The echogarden build matched the Python reference on 740 of 740 hand-picked words and 19,999 of
  20,000 random dictionary words. The npm `espeak-ng` CLI build, also with separators, reached 92%;
  `phonemizer` uses an older espeak-ng without phone breaks and reached 89–91%; splitting
  `ephone`'s IPA by rule reached 99.7% on the hand-picked words but about 97% on random ones.

## Consequences

- Pronunciation needs WebGPU with shader-f16. Without it, pronunciation is marked unavailable;
  there is no CPU fallback. Only Chrome on one 32 GB M4 Mac was tested; during an analysis the GPU
  process holds about 1.5 GB and the tab 1.6 GB.
- `session.release()` frees GPU memory but not the WebAssembly heap, so the app terminates the
  worker after each analysis.
- Chrome doesn't keep a 632 MB file in its HTTP cache, so every analysis spends about 0.9 s
  reading it from localhost and setting up the session. We don't rely on the cache.
- WebGPU's fp16 kernels shift log-probabilities by about 0.1 nat and phone margins by up to 0.7.
  All parity numbers come from synthetic speech, so flag thresholds get rechecked on real
  recordings during calibration.
- espeak-ng is GPL-3.0, like every build we tried, so any build that includes it is GPL-3.0, and
  our own license has to be GPL-compatible. The model is Apache-2.0. The espeak data covers every
  language (24 MB); an English-only build can come later.
- If the echogarden package goes unmaintained, `ephone` with our splitting rules is the fallback.
- The model URL, revision and sha256 are fixed in code. A different model needs a new ADR, and
  upgrading onnxruntime-web or the espeak-ng package means re-running the parity checks.
