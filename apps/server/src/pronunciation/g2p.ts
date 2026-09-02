import createEspeak from "@echogarden/espeak-ng-emscripten";
import { type Phone, cleanWord, parsePhones } from "@triolingo/pronunciation/phones";

export type Phonemizer = (word: string) => Phone[];

const voice = "en-us";

export async function createPhonemizer(): Promise<Phonemizer> {
  const espeak = await createEspeak();
  const worker = new espeak.eSpeakNGWorker();
  worker.set_voice(voice);
  const decoder = new TextDecoder();

  return (word) => {
    const { ptr } = worker.convert_to_phonemes(cleanWord(word), true);
    const { HEAPU8: heap, _free: free } = espeak;
    const text = decoder.decode(heap.subarray(ptr, heap.indexOf(0, ptr)));
    free(ptr);
    return parsePhones(text);
  };
}

export function lazyPhonemizer(): () => Promise<Phonemizer> {
  let loaded: Promise<Phonemizer> | undefined;
  return () => (loaded ??= createPhonemizer());
}
