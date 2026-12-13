// Tiny IndexedDB key-value wrapper. Every call resolves; failures yield undefined/false.
const DB = 'under-the-hood'
const STORE = 'kv'

let dbPromise: Promise<IDBDatabase | null> | null = null
let versionChangeHandler: (() => void) | null = null

/** Called when another tab/version needs to upgrade or delete the DB. We close and stop using it. */
export const onDbVersionChange = (fn: () => void): void => {
  versionChangeHandler = fn
}

function open(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          db.close()
          // Further calls fail (and surface the save-failed banner) until the page is reloaded.
          dbPromise = Promise.resolve(null)
          versionChangeHandler?.()
        }
        resolve(db)
      }
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) return resolve(undefined)
        try {
          const tx = db.transaction(STORE, mode)
          const req = fn(tx.objectStore(STORE))
          if (mode === 'readwrite') {
            // A write is only durable once the transaction completes (quota errors surface as abort).
            tx.oncomplete = () => resolve(req.result)
            tx.onabort = () => resolve(undefined)
            tx.onerror = () => resolve(undefined)
          } else {
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => resolve(undefined)
          }
        } catch {
          resolve(undefined)
        }
      }),
  )
}

export const idbGet = <T>(key: string): Promise<T | undefined> => run<T>('readonly', (s) => s.get(key))
export const idbSet = async (key: string, value: unknown): Promise<boolean> =>
  (await run('readwrite', (s) => s.put(value, key))) !== undefined

/**
 * Read, transform and write one key inside a single readwrite transaction, so concurrent tabs are serialized by IDB.
 * `fn` must be synchronous (an await would let the transaction auto-commit). Resolves on transaction complete.
 */
export function idbUpdate<T>(key: string, fn: (stored: unknown) => T): Promise<{ ok: boolean; value?: T }> {
  return open().then(
    (db) =>
      new Promise<{ ok: boolean; value?: T }>((resolve) => {
        if (!db) return resolve({ ok: false })
        try {
          const tx = db.transaction(STORE, 'readwrite')
          const store = tx.objectStore(STORE)
          let next: T | undefined
          let wrote = false
          const get = store.get(key)
          get.onsuccess = () => {
            try {
              next = fn(get.result)
              store.put(next, key)
              wrote = true
            } catch {
              tx.abort()
            }
          }
          tx.oncomplete = () => resolve(wrote ? { ok: true, value: next } : { ok: false })
          tx.onabort = () => resolve({ ok: false })
          tx.onerror = () => resolve({ ok: false })
        } catch {
          resolve({ ok: false })
        }
      }),
  )
}
