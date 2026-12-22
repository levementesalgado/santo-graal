import { lazy, Suspense } from 'preact/compat'
import { Layout } from '@/components/Layout'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { useLocation } from '@/lib/router'
import { ROUTE_PATHS } from '@/lib/index'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Analytics = lazy(() => import('@/pages/Analytics'))
const Regional = lazy(() => import('@/pages/Regional'))
const Predictions = lazy(() => import('@/pages/Predictions'))
const DataManagement = lazy(() => import('@/pages/DataManagement'))

const ROUTES: Record<string, typeof Dashboard> = {
  [ROUTE_PATHS.DASHBOARD]: Dashboard,
  [ROUTE_PATHS.ANALYTICS]: Analytics,
  [ROUTE_PATHS.REGIONAL]: Regional,
  [ROUTE_PATHS.PREDICTIONS]: Predictions,
  [ROUTE_PATHS.DATA_MANAGEMENT]: DataManagement,
}

export default function App() {
  const { pathname } = useLocation()
  const Page = ROUTES[pathname] ?? Dashboard
  return (
    <Layout>
      <ErrorBoundary>
        <Suspense fallback={
          <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              <span className="text-sm font-medium">Carregando...</span>
            </div>
          </div>
        }>
          <Page />
        </Suspense>
      </ErrorBoundary>
    </Layout>
  )
}
