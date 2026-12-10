import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { formatElapsedDuration } from '../../utils/format';

export default function ShiftElapsedClock({ startedAt, label = 'Tiempo en turno' }) {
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

  return (
    <span
      title={label}
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 shadow-2xs tabular-nums"
    >
      <Clock className="h-3.5 w-3.5 text-emerald-600" />
      <span>{formatElapsedDuration(startedAt, nowMs)}</span>
    </span>
  );
}
