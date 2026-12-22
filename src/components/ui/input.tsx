import type { JSX } from 'preact'
import { cn } from '@/lib/utils'
export const Input = ({ className, ...p }: JSX.IntrinsicElements['input']) => (
  <input className={cn('flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', className)} {...p} />
)
