import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, assert, describe, expect, test, vi } from "vitest";
import { useClipPlayer } from "./clip-player";

const first = "/api/sessions/7f3a/audio?startMs=41200&endMs=43900";
const second = "/api/sessions/7f3a/audio?startMs=52600&endMs=54100";

const unplayable = new DOMException("No supported source was found.", "NotSupportedError");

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
  const { result, unmount } = renderHook(useClipPlayer);
  return {
    toggle: (src: string) => act(() => result.current.toggle(src)),
    playing: () => result.current.playing,
    lastAudio: () => {
      const audio = audios.at(-1);
      assert(audio !== undefined, "No audio created");
      return audio;
    },
    unmount,
  };
}

describe("useClipPlayer", () => {
  test("pauses the current clip before starting another", () => {
    const { toggle, playing, lastAudio } = renderPlayer();

    toggle(first);
    const replaced = lastAudio();
    expect(replaced).toMatchObject({ src: first, calls: ["play"] });
    expect(playing()).toBe(first);

    toggle(second);

    expect(replaced.calls).toEqual(["play", "pause"]);
    expect(lastAudio()).toMatchObject({ src: second, calls: ["play"] });
    expect(playing()).toBe(second);
  });

  test("toggling the playing clip pauses it", () => {
    const { toggle, playing, lastAudio } = renderPlayer();

    toggle(first);
    toggle(first);

    expect(lastAudio()).toMatchObject({ src: first, calls: ["play", "pause"] });
    expect(playing()).toBeNull();
  });

  test.each([
    ["ends", (audio: FakeAudio) => audio.end()],
    ["can't be played", (audio: FakeAudio) => audio.playback.reject(unplayable)],
  ])("playing clears when the current clip %s", async (_, settle) => {
    const { toggle, playing, lastAudio } = renderPlayer();
    toggle(first);
    const replaced = lastAudio();
    toggle(second);
    const current = lastAudio();

    await act(async () => settle(replaced));
    expect(playing()).toBe(second);

    await act(async () => settle(current));
    expect(playing()).toBeNull();
  });

  test("pauses on unmount", () => {
    const { toggle, lastAudio, unmount } = renderPlayer();

    toggle(first);
    unmount();

    expect(lastAudio().calls).toEqual(["play", "pause"]);
  });
});
