import type { JSX } from 'preact'
import { cn } from '@/lib/utils'
export const Input = ({ className, ...p }: JSX.IntrinsicElements['input']) => (
  <input className={cn('flex h-11 w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-primary/50 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-50 sm:h-10', className)} {...p} />
)
