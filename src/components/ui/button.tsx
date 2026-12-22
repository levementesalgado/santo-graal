import { cloneElement } from 'preact'
import type { ComponentChildren, JSX, VNode } from 'preact'
import { cn } from '@/lib/utils'
const variants: Record<string, string> = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/90',
  destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  outline: 'border border-input bg-transparent hover:bg-accent hover:text-accent-foreground',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
  ghost: 'hover:bg-accent hover:text-accent-foreground',
  link: 'text-primary underline-offset-4 hover:underline',
}
const sizes: Record<string, string> = { default: 'h-10 px-4 py-2', sm: 'h-9 rounded-md px-3', lg: 'h-11 rounded-md px-8', icon: 'h-10 w-10' }
type Props = JSX.IntrinsicElements['button'] & { variant?: string; size?: string; asChild?: boolean; children?: ComponentChildren; disabled?: boolean; type?: string }
export function Button({ className, variant = 'default', size = 'default', asChild, children, ...p }: Props) {
  const cls = cn('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0', variants[variant], sizes[size], className)
  if (asChild && children && typeof children === 'object') return cloneElement(children as VNode, { className: cls })
  return <button className={cls} {...p}>{children}</button>
}
