export function Slider({ value, max = 100, step = 1, onValueChange, className }: { value: number[]; max?: number; step?: number; onValueChange?: (v: number[]) => void; className?: string }) {
  return <input type="range" min={0} max={max} step={step} value={value[0]} onInput={e => onValueChange?.([Number((e.target as HTMLInputElement).value)])} className={className ?? 'w-full accent-primary'} />
}
