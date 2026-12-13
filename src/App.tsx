import { navigate, useRoute } from './nav.ts'
import { Today } from './screens/Today.tsx'
import { MapScreen } from './screens/Map.tsx'
import { Session } from './screens/Session.tsx'
import { StatusBanner } from './components/StatusBanner.tsx'
import { ConceptDetail } from './screens/ConceptDetail.tsx'

export function App() {
  const route = useRoute()
  const inSession = route.name === 'session'

  return (
    <>
      <main className="app">
        <StatusBanner />
        {route.name === 'today' && <Today />}
        {route.name === 'map' && <MapScreen />}
        {route.name === 'session' && <Session />}
        {route.name === 'concept' && <ConceptDetail id={route.id} />}
      </main>
      {!inSession && (
        <nav className="tabbar" aria-label="Main">
          <div>
            <button className="tab" aria-current={route.name === 'today' ? 'page' : undefined} onClick={() => navigate({ name: 'today' })}>
              Today
            </button>
            <button
              className="tab"
              aria-current={route.name === 'map' || route.name === 'concept' ? 'page' : undefined}
              onClick={() => navigate({ name: 'map' })}
            >
              Map
            </button>
          </div>
        </nav>
      )}
    </>
  )
}
