import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'today' }
  | { name: 'map' }
  | { name: 'session' }
  | { name: 'concept'; id: string }

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  switch (parts[0]) {
    case 'map':
      return { name: 'map' }
    case 'session':
      return { name: 'session' }
    case 'concept':
      return parts[1] ? { name: 'concept', id: decodeURIComponent(parts[1]) } : { name: 'map' }
    default:
      return { name: 'today' }
  }
}

export const routeToHash = (r: Route): string =>
  r.name === 'today' ? '#/' : r.name === 'concept' ? `#/concept/${encodeURIComponent(r.id)}` : `#/${r.name}`

const listeners = new Set<() => void>()
let snapshot = location.hash

window.addEventListener('popstate', () => {
  snapshot = location.hash
  listeners.forEach((l) => l())
})

/** Marks entries we pushed; the entry the app was opened on (deep link, reload of it) has no marker. */
const IN_APP = { uth: true }

/** Pushes a history entry so the OS back gesture returns to the previous screen. */
export function navigate(r: Route) {
  const hash = routeToHash(r)
  if (hash === location.hash) return
  history.pushState(IN_APP, '', hash)
  snapshot = location.hash
  listeners.forEach((l) => l())
}

/** Goes back within the app. If there is no in-app entry behind us, replaces this one with Today instead of leaving. */
export function back() {
  if ((history.state as { uth?: boolean } | null)?.uth) return history.back()
  history.replaceState(null, '', routeToHash({ name: 'today' }))
  snapshot = location.hash
  listeners.forEach((l) => l())
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )
  return parseHash(hash)
}
