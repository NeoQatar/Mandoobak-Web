'use client';

import { useEffect, useRef, useState } from 'react';

const integer = new Intl.NumberFormat('en');
export function AnimatedNumber({ value, format = integer.format, duration = 600 }: {
  value: number;
  format?: (number: number) => string;
  duration?: number;
}) {
  const [display, setDisplay] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = current.current;
    const begin = performance.now();
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      current.current = value;
      setDisplay(value);
    };
    const step = (now: number) => {
      const progress = Math.min(1, (now - begin) / duration);
      current.current = start + (value - start) * (1 - (1 - progress) ** 3);
      setDisplay(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    const onPreferenceChange = () => { if (preference.matches) finish(); };
    if (preference.matches || duration <= 0 || start === value) finish();
    else frame = requestAnimationFrame(step);
    preference.addEventListener('change', onPreferenceChange);
    return () => {
      cancelAnimationFrame(frame);
      preference.removeEventListener('change', onPreferenceChange);
    };
  }, [value, duration]);

  return <span className="tabular-nums">
    <span className="sr-only">{format(value)}</span>
    <span aria-hidden="true">{format(display)}</span>
  </span>;
}
