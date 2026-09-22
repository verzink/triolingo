import { useRef, useState } from "react";
import { flushSync } from "react-dom";

export function useShowMore(total: number, batchSize: number, focusSelector: string) {
  const [shown, setShown] = useState(batchSize);
  const list = useRef<HTMLUListElement>(null);

  const showMore = () => {
    flushSync(() => setShown(shown + batchSize));
    list.current?.querySelectorAll<HTMLElement>(focusSelector)[shown]?.focus();
  };

  return { list, shown, nextBatch: Math.min(batchSize, total - shown), showMore };
}
