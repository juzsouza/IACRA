import assert from "node:assert/strict";
import {
  safeGetStorageItem,
  safeRemoveStorageItem,
  safeSetJsonStorageItem,
  safeSetStorageItem,
} from "../utils/safeStorage";

function withMutedWarnings<T>(run: () => T): T {
  const originalWarn = console.warn;
  console.warn = () => undefined;
  try {
    return run();
  } finally {
    console.warn = originalWarn;
  }
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key: string) {
      return values.has(key) ? values.get(key)! : null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

console.log("=== TESTES DE ARMAZENAMENTO SEGURO (SAFARI / iOS) ===");

// Leitura e gravação normais continuam funcionando.
{
  const storage = createMemoryStorage({ "music_school_state": '{"students":[]}' });
  assert.equal(safeGetStorageItem("music_school_state", storage), '{"students":[]}');
  assert.equal(safeSetJsonStorageItem("music_school_state", { students: [1, 2] }, storage), true);
  assert.equal(storage.values.get("music_school_state"), '{"students":[1,2]}');
  console.log("✔ Leitura e gravação normais preservadas.");
}

// Falha de leitura do navegador não pode interromper a inicialização.
{
  const storage = {
    getItem() {
      throw Object.assign(new Error("Storage access denied"), { name: "SecurityError" });
    },
  };
  const result = withMutedWarnings(() => safeGetStorageItem("music_school_state", storage));
  assert.equal(result, null);
  console.log("✔ Falha de leitura retorna ausência de snapshot sem lançar exceção.");
}

// Quota excedida não pode derrubar a interface nem apagar o snapshot anterior.
{
  const storage = {
    values: new Map<string, string>([["music_school_state", '{"classes":[{"id":"offline-1"}]}']]),
    getItem(key: string) {
      return this.values.get(key) ?? null;
    },
    setItem() {
      throw Object.assign(new Error("The quota has been exceeded."), { name: "QuotaExceededError" });
    },
  };
  const previousSnapshot = storage.getItem("music_school_state");
  const result = withMutedWarnings(() =>
    safeSetJsonStorageItem("music_school_state", { classes: [] }, storage),
  );

  assert.equal(result, false);
  assert.equal(storage.getItem("music_school_state"), previousSnapshot);
  console.log("✔ QuotaExceededError é tratado e o snapshot anterior não é removido.");
}

// Uma falha genérica de setItem também não deve escapar para a interface.
{
  const storage = {
    setItem() {
      throw new Error("Storage is unavailable");
    },
  };
  const result = withMutedWarnings(() => safeSetStorageItem("pending_class_syncs_v1", "{}", storage));
  assert.equal(result, false);
  console.log("✔ Falha ao gravar retorna false sem propagar exceção.");
}

// Dados não serializáveis também são tratados sem derrubar a tela.
{
  const circular: { self?: unknown } = {};
  circular.self = circular;
  const storage = createMemoryStorage();
  const result = withMutedWarnings(() => safeSetJsonStorageItem("music_school_state", circular, storage));
  assert.equal(result, false);
  assert.equal(storage.values.has("music_school_state"), false);
  console.log("✔ Falha de serialização é tratada com segurança.");
}

// Remoção também deve falhar sem interromper a interface.
{
  const storage = createMemoryStorage({ temporary: "value" });
  const result = withMutedWarnings(() => safeRemoveStorageItem("temporary", {
    removeItem(key: string) {
      storage.values.delete(key);
    },
  }));
  assert.equal(result, true);
  assert.equal(storage.values.has("temporary"), false);
  console.log("✔ Remoção segura de itens preservada.");
}

console.log("\n🎉 Todos os testes de armazenamento seguro passaram.");
