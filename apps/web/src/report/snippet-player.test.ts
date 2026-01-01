import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, assert, expect, test, vi } from "vitest";
import { useSnippetPlayer } from "./snippet-player";

const first = "/api/sessions/7f3a/audio?startMs=41200&endMs=43900";
const second = "/api/sessions/7f3a/audio?startMs=52600&endMs=54100";

const unplayable = new DOMException(
  "Failed to load because no supported source was found.",
  "NotSupportedError",
);
const interrupted = new DOMException(
  "The play() request was interrupted by a call to pause().",
  "AbortError",
);

class FakeAudio extends EventTarget {
  readonly src: string;
  readonly calls: ("play" | "pause")[] = [];
  readonly playback = Promise.withResolvers<void>();

  constructor(src: string) {
    super();
    this.src = src;
  }

  play() {
    this.calls.push("play");
    return this.playback.promise;
  }

  pause() {
    this.calls.push("pause");
  }

  end() {
    this.dispatchEvent(new Event("ended"));
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPlayer() {
  const audios: FakeAudio[] = [];
  vi.stubGlobal(
    "Audio",
    class extends FakeAudio {
      constructor(src: string) {
        super(src);
        audios.push(this);
      }
    },
  );
  const { result, unmount } = renderHook(useSnippetPlayer);
  return {
    toggle: (src: string) => act(() => result.current.toggle(src)),
    playing: () => result.current.playing,
    lastAudio: () => {
      const audio = audios.at(-1);
      assert(audio !== undefined, "No audio has been created");
      return audio;
    },
    unmount,
  };
}

test("plays the clip it is given and reports it as playing", () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);

  expect(lastAudio()).toMatchObject({ src: first, calls: ["play"] });
  expect(playing()).toBe(first);
});

test("pauses the playing clip before it plays another", () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);
  const replaced = lastAudio();
  toggle(second);

  expect(replaced.calls).toEqual(["play", "pause"]);
  expect(lastAudio()).toMatchObject({ src: second, calls: ["play"] });
  expect(playing()).toBe(second);
});

test("pauses the playing clip when it is toggled again", () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);
  toggle(first);

  expect(lastAudio()).toMatchObject({ src: first, calls: ["play", "pause"] });
  expect(playing()).toBeNull();
});

test("nothing plays once the clip ends", async () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);
  await act(async () => lastAudio().playback.resolve());
  act(() => lastAudio().end());

  expect(playing()).toBeNull();
});

test("nothing plays when the clip can't be played", async () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);
  await act(async () => lastAudio().playback.reject(unplayable));

  expect(playing()).toBeNull();
});

test("a replaced clip that fails or ends leaves the new one playing", async () => {
  const { toggle, playing, lastAudio } = renderPlayer();

  toggle(first);
  const replaced = lastAudio();
  toggle(second);
  await act(async () => replaced.playback.reject(interrupted));
  expect(playing()).toBe(second);

  act(() => replaced.end());
  expect(playing()).toBe(second);
});

test("pauses the clip when the page goes away", () => {
  const { toggle, lastAudio, unmount } = renderPlayer();

  toggle(first);
  unmount();

  expect(lastAudio().calls).toEqual(["play", "pause"]);
});
