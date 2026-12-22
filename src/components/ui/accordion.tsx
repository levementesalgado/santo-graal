import { createContext } from 'preact'
import { useContext, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { cn } from '@/lib/utils'
const Ctx = createContext<{ open: string[]; toggle: (v: string) => void }>({ open: [], toggle: () => {} })
const ItemCtx = createContext('')
export function Accordion({ type, defaultValue, className, children }: { type?: string; defaultValue?: string[]; className?: string; children?: ComponentChildren; collapsible?: boolean }) {
  const [open, setOpen] = useState<string[]>(defaultValue ?? [])
  const toggle = (v: string) => setOpen(prev => prev.includes(v) ? prev.filter(x => x !== v) : type === 'single' ? [v] : [...prev, v])
  return <Ctx.Provider value={{ open, toggle }}><div className={className}>{children}</div></Ctx.Provider>
}
export const AccordionItem = ({ value, className, children }: { value: string; className?: string; children?: ComponentChildren }) => (
  <ItemCtx.Provider value={value}><div className={cn('border-b', className)}>{children}</div></ItemCtx.Provider>)
export function AccordionTrigger({ className, children }: { className?: string; children?: ComponentChildren }) {
  const { open, toggle } = useContext(Ctx); const value = useContext(ItemCtx)
  return <button aria-expanded={open.includes(value)} onClick={() => toggle(value)} className={cn('flex w-full items-center justify-between py-4 text-sm font-medium hover:underline', className)}>{children}<span aria-hidden>{open.includes(value) ? '−' : '+'}</span></button>
}
export function AccordionContent({ className, children }: { className?: string; children?: ComponentChildren }) {
  const { open } = useContext(Ctx); const value = useContext(ItemCtx)
  if (!open.includes(value)) return null
  return <div className={cn('pb-4 text-sm', className)}>{children}</div>
}
