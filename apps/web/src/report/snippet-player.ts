import { useEffect, useRef, useState } from "react";

export function useSnippetPlayer(): { playing: string | null; toggle: (src: string) => void } {
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => () => audio.current?.pause(), []);

  const toggle = (src: string) => {
    audio.current?.pause();
    if (src === playing) {
      audio.current = null;
      setPlaying(null);
      return;
    }
    const next = new Audio(src);
    const finish = () => {
      if (audio.current === next) {
        audio.current = null;
        setPlaying(null);
      }
    };
    audio.current = next;
    setPlaying(src);
    next.addEventListener("ended", finish);
    next.play().catch(finish);
  };

  return { playing, toggle };
}
