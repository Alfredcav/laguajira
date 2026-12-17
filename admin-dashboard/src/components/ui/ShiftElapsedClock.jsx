import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { formatElapsedDuration } from '../../utils/format';

export default function ShiftElapsedClock({
  startedAt,
  label = 'Tiempo en turno',
  theme = 'default'
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!startedAt) return undefined;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  if (!startedAt) return null;

  const isSage = theme === 'sage';

  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold shadow-2xs tabular-nums ${
        isSage
          ? 'border-[var(--lg-sage)]/35 bg-white text-[var(--lg-petrol)]'
          : 'border-emerald-300 bg-white text-emerald-800'
      }`}
    >
      <Clock className={`h-3.5 w-3.5 ${isSage ? 'text-[var(--lg-sage)]' : 'text-emerald-600'}`} />
      <span>{formatElapsedDuration(startedAt, nowMs)}</span>
    </span>
  );
}
