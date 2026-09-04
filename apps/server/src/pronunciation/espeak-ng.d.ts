declare module "@echogarden/espeak-ng-emscripten" {
  type EspeakWorker = {
    set_voice(voice: string): number;
    convert_to_phonemes(text: string, useIpa: boolean): { ptr: number };
  };

  type Espeak = {
    eSpeakNGWorker: new () => EspeakWorker;
    HEAPU8: Uint8Array;
    _free: (pointer: number) => void;
  };

  export default function createEspeak(): Promise<Espeak>;
}
