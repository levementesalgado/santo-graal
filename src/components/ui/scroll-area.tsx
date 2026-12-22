import type { ComponentChildren, JSX } from 'preact'
import { cn } from '@/lib/utils'
export const ScrollArea = ({ className, ...p }: JSX.IntrinsicElements['div'] & { children?: ComponentChildren }) => (
  <div className={cn('overflow-auto', className)} {...p} />)
