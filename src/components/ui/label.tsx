import type { ComponentChildren, JSX } from 'preact'
import { cn } from '@/lib/utils'
export const Label = ({ className, ...p }: JSX.IntrinsicElements['label'] & { children?: ComponentChildren; htmlFor?: string }) => (
  <label className={cn('text-sm font-medium leading-none', className)} {...p} />)
