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
  <div role="tablist" className={cn('inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground', className)} {...p} />)
export function TabsTrigger({ value, className, children, ...p }: { value: string; className?: string; children?: ComponentChildren }) {
  const { value: current, set } = useContext(Ctx)
  const active = current === value
  return <button role="tab" aria-selected={active} onClick={() => set(value)} className={cn('inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium', active && 'bg-background text-foreground shadow-sm', className)} {...p}>{children}</button>
}
export function TabsContent({ value, className, children }: { value: string; className?: string; children?: ComponentChildren }) {
  const { value: current } = useContext(Ctx)
  if (current !== value) return null
  return <div role="tabpanel" className={cn('mt-2', className)}>{children}</div>
}
