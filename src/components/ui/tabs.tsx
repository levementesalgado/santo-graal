import { createContext } from 'preact'
import { useContext, useState } from 'preact/hooks'
import type { ComponentChildren, JSX } from 'preact'
import { cn } from '@/lib/utils'
const Ctx = createContext<{ value: string; set: (v: string) => void }>({ value: '', set: () => {} })
export function Tabs({ defaultValue, value, onValueChange, className, children }: { defaultValue?: string; value?: string; onValueChange?: (v: string) => void; className?: string; children?: ComponentChildren }) {
  const [inner, setInner] = useState(defaultValue ?? '')
  const current = value ?? inner
  return <Ctx.Provider value={{ value: current, set: v => { setInner(v); onValueChange?.(v) } }}><div className={className}>{children}</div></Ctx.Provider>
}
export const TabsList = ({ className, ...p }: JSX.IntrinsicElements['div'] & { children?: ComponentChildren }) => (
  <div role="tablist" className={cn('inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border border-border/70 bg-muted/60 p-1 text-muted-foreground sm:min-h-10', className)} {...p} />)
export function TabsTrigger({ value, className, children, ...p }: { value: string; className?: string; children?: ComponentChildren }) {
  const { value: current, set } = useContext(Ctx)
  const active = current === value
  return <button role="tab" aria-selected={active} onClick={() => set(value)} className={cn('inline-flex min-h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-[background-color,color,box-shadow,transform] duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] sm:min-h-8 sm:px-3 sm:py-1.5', active && 'bg-primary/15 text-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] ring-1 ring-primary/35', className)} {...p}>{children}</button>
}
export function TabsContent({ value, className, children }: { value: string; className?: string; children?: ComponentChildren }) {
  const { value: current } = useContext(Ctx)
  if (current !== value) return null
  return <div role="tabpanel" className={cn('mt-2', className)}>{children}</div>
}
