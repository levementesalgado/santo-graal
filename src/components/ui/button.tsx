import { cloneElement } from 'preact'
import type { ComponentChildren, JSX, VNode } from 'preact'
import { cn } from '@/lib/utils'
const variants: Record<string, string> = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/90',
  destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  outline: 'border border-border bg-card/70 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] hover:border-primary/50 hover:bg-muted/70 hover:text-foreground active:bg-muted',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
  ghost: 'hover:bg-muted/70 hover:text-foreground active:bg-muted',
  link: 'text-primary underline-offset-4 hover:underline',
}
const sizes: Record<string, string> = { default: 'h-11 px-4 py-2 sm:h-10', sm: 'h-10 rounded-lg px-3.5 sm:h-9 sm:px-3', lg: 'h-12 rounded-xl px-8 sm:h-11', icon: 'h-11 w-11 rounded-xl sm:h-10 sm:w-10' }
type Props = JSX.IntrinsicElements['button'] & { variant?: string; size?: string; asChild?: boolean; children?: ComponentChildren; disabled?: boolean; type?: string }
export function Button({ className, variant = 'default', size = 'default', asChild, children, ...p }: Props) {
  const cls = cn('inline-flex min-w-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-[background-color,border-color,color,transform,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0', variants[variant], sizes[size], className)
  if (asChild && children && typeof children === 'object') return cloneElement(children as VNode, { className: cls })
  return <button className={cls} {...p}>{children}</button>
}
