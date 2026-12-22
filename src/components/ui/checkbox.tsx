import { cn } from '@/lib/utils'
export function Checkbox({ checked, onCheckedChange, className, id }: { checked?: boolean; onCheckedChange?: (v: boolean) => void; className?: string; id?: string }) {
  return <input id={id} type="checkbox" checked={checked} onChange={e => onCheckedChange?.((e.target as HTMLInputElement).checked)} className={cn('h-5 w-5 shrink-0 cursor-pointer rounded-md border border-primary accent-primary sm:h-4 sm:w-4', className)} />
}
