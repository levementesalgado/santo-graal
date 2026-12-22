const KNOWN_ROUTES = [
  '/analise-avancada',
  '/analise-regional',
  '/modelos-preditivos',
  '/gerenciamento-dados',
]

export function appBasename(
  pathname = typeof window === 'undefined' ? '/' : window.location.pathname,
): string {
  const route = KNOWN_ROUTES.find(
    candidate => pathname === candidate || pathname.endsWith(candidate),
  )
  if (route) return pathname.slice(0, -route.length)
  return pathname === '/' ? '' : pathname.replace(/\/$/, '')
}

export function assetUrl(path: string): string {
  return `${appBasename()}/${path.replace(/^\//, '')}`
}
