import { dismissSaveError, useStorageStatus } from '../storage/store.ts'

/** Small non-blocking notices about storage health. Styled as a well so it reads as a notice, not a card. */
export function StatusBanner() {
  const s = useStorageStatus()
  if (s.needsReload)
    return (
      <div role="alert" className="well flex items-center gap-3 mb-4">
        <span className="flex-1">Another tab updated the app's storage. Reload to keep saving your progress.</span>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    )
  if (s.saveFailed && !s.dismissed)
    return (
      <div role="alert" className="well flex items-center gap-3 mb-4">
        <span className="flex-1">Your last review could not be saved on this device. Export your progress to be safe.</span>
        <button className="btn" onClick={dismissSaveError}>Dismiss</button>
      </div>
    )
  return null
}
