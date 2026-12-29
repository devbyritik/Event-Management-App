// Website version of DateTimeField: the browser's own date and time inputs.
import { useId } from 'react';
import { Brand } from '../constants/brand';

const pad = (n) => String(n).padStart(2, '0');
const dateValue = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeValue = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function DateTimeField({ label, value, onChange, minimumDate, error }) {
  const id = useId();
  const setDate = (text) => {
    const [y, m, d] = text.split('-').map(Number);
    if (!y || y < 1900 || !m || !d) return; // still typing / cleared
    const next = new Date(value);
    next.setFullYear(y, m - 1, d);
    onChange(next);
  };
  const setTime = (text) => {
    const [h, min] = text.split(':').map(Number);
    if (!Number.isInteger(h) || !Number.isInteger(min)) return;
    const next = new Date(value);
    next.setHours(h, min, 0, 0);
    onChange(next);
  };
  return (
    <div className="w-dt">
      {label ? <label htmlFor={id}>{label}</label> : null}
      <div className="w-dt-row" style={error ? { borderColor: Brand.error } : undefined}>
        <input id={id} type="date" value={dateValue(value)} min={minimumDate ? dateValue(minimumDate) : undefined} onChange={(e) => setDate(e.target.value)} />
        <input type="time" aria-label={`${label || 'Selected'} time`} value={timeValue(value)} onChange={(e) => setTime(e.target.value)} />
      </div>
      {error ? <p>{error}</p> : null}
    </div>
  );
}
