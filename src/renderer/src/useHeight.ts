import { useLayoutEffect, useRef } from 'react';

/** Calls `onHeight` with the element's rendered height now and whenever it changes. */
export function useHeight<T extends HTMLElement>(onHeight: (height: number) => void, enabled = true) {
  const ref = useRef<T>(null);
  const callback = useRef(onHeight);
  callback.current = onHeight;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const report = () => callback.current(element.offsetHeight);
    const observer = new ResizeObserver(report);
    observer.observe(element);
    report();
    return () => observer.disconnect();
  }, [enabled]);
  return ref;
}
