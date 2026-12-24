export const prompts = ['happy', 'regret', 'grateful', 'next'] as const
export type Memories = Partial<Record<(typeof prompts)[number], string>>
export async function memories(year: number, values?: Memories, clearAll = false) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('yozora-private', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('memories')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
  try {
    return await new Promise<Memories>((resolve, reject) => {
      const transaction = db.transaction('memories', values ? 'readwrite' : 'readonly')
      const records = transaction.objectStore('memories')
      if (values) {
        const data = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()))
        if (Object.keys(data).length) records.put(data, year)
        else if (clearAll) records.clear()
        else records.delete(year)
      }
      const result = records.get(year)
      transaction.oncomplete = () => resolve(result.result || {})
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}
