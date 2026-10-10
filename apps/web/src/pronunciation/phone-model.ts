import type { LogProbs } from "@triolingo/pronunciation/align";
import { vocabSize } from "@triolingo/pronunciation/vocab";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import * as ort from "onnxruntime-web/webgpu";
import { logSoftmax, modelInput } from "./log-probs";

const modelUrl = "/api/pronunciation/model";
const errorsOnly = 3;

export function openPhoneModel(): Promise<ort.InferenceSession> {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  ort.env.logLevel = "error";
  return ort.InferenceSession.create(modelUrl, {
    executionProviders: ["webgpu"],
    graphOptimizationLevel: "all",
    logSeverityLevel: errorsOnly,
  });
}

function logProbsFrom(logits: ort.Tensor | undefined): LogProbs {
  const [, frames, classes] = logits?.dims ?? [];
  if (!(logits?.data instanceof Float32Array) || frames === undefined || classes !== vocabSize) {
    throw new Error(`The phone model's output isn't float32 logits over ${vocabSize} classes`);
  }
  return logSoftmax(logits.data, frames, classes);
}

export async function runPhoneModel(
  model: ort.InferenceSession,
  samples: Int16Array,
): Promise<LogProbs> {
  const [inputName] = model.inputNames;
  const [outputName] = model.outputNames;
  if (inputName === undefined || outputName === undefined) {
    throw new Error("The phone model has no input or no output");
  }
  const input = modelInput(samples);
  const outputs = await model.run({
    [inputName]: new ort.Tensor("float32", input, [1, input.length]),
  });
  try {
    return logProbsFrom(outputs[outputName]);
  } finally {
    for (const output of Object.values(outputs)) {
      output.dispose();
    }
  }
}
