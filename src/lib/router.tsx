import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { appBasename } from './base'

const listeners = new Set<() => void>()
function emit() { listeners.forEach(fn => fn()) }
if (typeof window !== 'undefined') window.addEventListener('popstate', emit)

export function currentPath(): string {
  const base = appBasename()
  const path = window.location.pathname
  const rest = base && path.startsWith(base) ? path.slice(base.length) : path
  return rest === '' ? '/' : rest
}
export function navigate(to: string) {
  window.history.pushState(null, '', `${appBasename()}${to}`)
  emit(); window.scrollTo(0, 0)
}
export function useLocation() {
  const [, setTick] = useState(0)
  useEffect(() => { const fn = () => setTick(t => t + 1); listeners.add(fn); return () => { listeners.delete(fn) } }, [])
  return { pathname: currentPath() }
}
type LinkProps = { to: string; children?: ComponentChildren; className?: string; title?: string; onClick?: (e: MouseEvent) => void }
export function Link({ to, onClick, ...props }: LinkProps) {
  return <a href={`${appBasename()}${to}`} onClick={(e: MouseEvent) => { e.preventDefault(); navigate(to); onClick?.(e as never) }} {...props} />
}
export function NavLink({ to, className, ...props }: Omit<LinkProps, 'className'> & { className?: string | ((s: { isActive: boolean }) => string) }) {
  const { pathname } = useLocation()
  const isActive = pathname === to
  const cls = typeof className === 'function' ? className({ isActive }) : className
  return <Link to={to} className={cls} aria-current={isActive ? 'page' : undefined} {...props} />
}
