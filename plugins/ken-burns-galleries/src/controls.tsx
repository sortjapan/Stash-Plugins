import { h } from "./react";

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}

export function Range({ label, value, min, max, step = 1, unit = "", onChange }: RangeProps) {
  return (
    <label className="kbg-set-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e: any) => onChange(Number(e.target.value))} />
      <b>{Number.isInteger(step) ? value : value.toFixed(2)}{unit}</b>
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="kbg-set-row kbg-set-check">
      <input type="checkbox" checked={checked} onChange={(e: any) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <label className="kbg-set-row">
      <span>{label}</span>
      <select value={value} onChange={(e: any) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function TextField(props: {
  label: string; value: string; type?: string; placeholder?: string; onChange: (v: string) => void;
}) {
  return (
    <label className="kbg-set-row">
      <span>{props.label}</span>
      <input type={props.type ?? "text"} value={props.value} placeholder={props.placeholder}
        autoComplete="off" spellCheck={false} className="kbg-text"
        onChange={(e: any) => props.onChange(e.target.value)} />
    </label>
  );
}
