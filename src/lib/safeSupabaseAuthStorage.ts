import type { SupportedStorage } from "@supabase/supabase-js";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type StorageGetter = () => StorageLike | null;

/**
 * Supabase Auth normally writes its session directly to localStorage.
 * On older Safari versions, storage access or writes can throw. In that
 * case keep the current tab's session in memory rather than letting the
 * storage exception break authentication.
 *
 * A memory fallback is intentionally temporary: when localStorage cannot
 * accept a write, the session may not survive a page reload or browser close.
 */
export function createSafeSupabaseAuthStorage(
  getStorage: StorageGetter = () => {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  },
): SupportedStorage {
  const fallback = new Map<string, string | null>();
  const reported = new Set<string>();

  const warnOnce = (operation: string, key: string, error: unknown) => {
    const name =
      error && typeof error === "object" && "name" in error
        ? String((error as { name?: unknown }).name || "StorageError")
        : "StorageError";
    const signature = `${operation}:${key}:${name}`;
    if (reported.has(signature)) return;
    reported.add(signature);
    console.warn(
      `[IACRA Auth Storage] Não foi possível ${operation} "${key}". A sessão continuará em memória nesta aba.`,
      error,
    );
  };

  return {
    getItem(key) {
      if (fallback.has(key)) return fallback.get(key) ?? null;
      try {
        return getStorage()?.getItem(key) ?? null;
      } catch (error) {
        warnOnce("ler", key, error);
        return null;
      }
    },

    setItem(key, value) {
      try {
        const target = getStorage();
        if (!target) {
          fallback.set(key, value);
          return;
        }
        target.setItem(key, value);
        fallback.delete(key);
      } catch (error) {
        fallback.set(key, value);
        warnOnce("gravar", key, error);
      }
    },

    removeItem(key) {
      try {
        const target = getStorage();
        if (!target) {
          fallback.set(key, null);
          return;
        }
        target.removeItem(key);
        fallback.delete(key);
      } catch (error) {
        // A tombstone prevents an older persisted token from being reused
        // during this tab's lifetime if localStorage refuses the removal.
        fallback.set(key, null);
        warnOnce("remover", key, error);
      }
    },
  };
}

export const safeSupabaseAuthStorage = createSafeSupabaseAuthStorage();
