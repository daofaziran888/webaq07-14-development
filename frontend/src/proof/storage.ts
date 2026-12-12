// 校对/印制流程的本地持久化：浏览器里落在 localStorage，测试或无浏览器环境退到内存。
const memory = new Map<string, string>()

export function readStore<T>(key: string, fallback: T): T {
  let raw: string | null = null
  try {
    raw = typeof localStorage !== 'undefined' && localStorage ? localStorage.getItem(key) : null
  } catch {
    raw = null
  }
  if (raw === null) {
    if (memory.has(key)) raw = memory.get(key) ?? null
  }
  if (raw === null) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeStore<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value)
  memory.set(key, serialized)
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(key, serialized)
    }
  } catch {
    // 无可用 localStorage 时仅保留内存副本，接口行为不变。
  }
}

export function clearStore(key: string): void {
  memory.delete(key)
  try {
    if (typeof localStorage !== 'undefined' && localStorage) localStorage.removeItem(key)
  } catch {
    // 忽略
  }
}

// 测试辅助：清空全部校对印制流程数据。
export function resetProofStorage(keys: string[]): void {
  for (const key of keys) clearStore(key)
}
