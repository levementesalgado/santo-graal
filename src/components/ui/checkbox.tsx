import { cn } from '@/lib/utils'
export function Checkbox({ checked, onCheckedChange, className, id }: { checked?: boolean; onCheckedChange?: (v: boolean) => void; className?: string; id?: string }) {
  return <input id={id} type="checkbox" checked={checked} onChange={e => onCheckedChange?.((e.target as HTMLInputElement).checked)} className={cn('h-4 w-4 shrink-0 rounded border border-primary accent-primary', className)} />
}
