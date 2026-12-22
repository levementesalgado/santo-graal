import type { ComponentChildren, JSX } from 'preact'
import { cn } from '@/lib/utils'
type P = JSX.IntrinsicElements['div'] & { children?: ComponentChildren }
export const Card = ({ className, ...p }: P) => <div className={cn('rounded-xl border bg-card text-card-foreground shadow', className)} {...p} />
export const CardHeader = ({ className, ...p }: P) => <div className={cn('flex flex-col space-y-1.5 p-6', className)} {...p} />
export const CardTitle = ({ className, ...p }: P) => <div className={cn('font-semibold leading-none tracking-tight', className)} {...p} />
export const CardDescription = ({ className, ...p }: P) => <div className={cn('text-sm text-muted-foreground', className)} {...p} />
export const CardContent = ({ className, ...p }: P) => <div className={cn('p-6 pt-0', className)} {...p} />
export const CardFooter = ({ className, ...p }: P) => <div className={cn('flex items-center p-6 pt-0', className)} {...p} />
