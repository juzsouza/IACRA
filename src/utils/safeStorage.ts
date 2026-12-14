/**
 * Acesso defensivo ao localStorage.
 *
 * Safari/iOS pode bloquear o acesso ao armazenamento ou lançar QuotaExceededError.
 * Essas falhas não devem impedir a abertura da interface nem interromper o uso online.
 * Não removemos dados automaticamente: snapshots e filas offline podem conter alterações
 * que ainda precisam ser sincronizadas.
 */

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

const reportedFailures = new Set<string>();

function warnOnce(operation: string, key: string, error: unknown): void {
  const errorName =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name || "StorageError")
      : "StorageError";
  const signature = `${operation}:${key}:${errorName}`;

  if (reportedFailures.has(signature)) return;
  reportedFailures.add(signature);

  console.warn(
    `[IACRA Storage] Não foi possível ${operation} "${key}". A aplicação continuará sem interromper a tela atual.`,
    error,
  );
}

/** Lê um item sem permitir que falhas de acesso ao armazenamento derrubem a inicialização. */
export function safeGetStorageItem(
  key: string,
  storage?: StorageReader,
): string | null {
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    return target ? target.getItem(key) : null;
  } catch (error) {
    warnOnce("ler", key, error);
    return null;
  }
}

/** Grava uma string sem propagar SecurityError ou QuotaExceededError para a interface. */
export function safeSetStorageItem(
  key: string,
  value: string,
  storage?: StorageWriter,
): boolean {
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return false;

    target.setItem(key, value);
    return true;
  } catch (error) {
    warnOnce("gravar", key, error);
    return false;
  }
}

/** Serializa e grava dados JSON com o mesmo tratamento defensivo. */
export function safeSetJsonStorageItem(
  key: string,
  value: unknown,
  storage?: StorageWriter,
): boolean {
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== "string") return false;
    return safeSetStorageItem(key, serialized, storage);
  } catch (error) {
    warnOnce("serializar/gravar", key, error);
    return false;
  }
}


/** Remove um item sem propagar falhas de acesso ao armazenamento. */
export function safeRemoveStorageItem(
  key: string,
  storage?: Pick<Storage, "removeItem">,
): boolean {
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return false;
    target.removeItem(key);
    return true;
  } catch (error) {
    warnOnce("remover", key, error);
    return false;
  }
}
