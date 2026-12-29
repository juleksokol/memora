/** Prosi przeglądarkę, by nie usuwała danych przy braku miejsca. */
export const requestPersistence = async (): Promise<boolean> => {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}

export const isPersistent = async (): Promise<boolean> => {
  try {
    return await navigator.storage.persisted()
  } catch {
    return false
  }
}
