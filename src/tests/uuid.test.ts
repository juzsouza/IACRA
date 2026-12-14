import assert from "node:assert/strict";
import { createUuid } from "../utils/uuid";

console.log("=== TESTES DE UUID COMPATÍVEL COM SAFARI ANTIGO ===");

{
  const mockCrypto = {
    getRandomValues(bytes: Uint8Array) {
      bytes.fill(0);
      return bytes;
    },
  } as unknown as Crypto & { randomUUID?: () => string };

  const id = createUuid(mockCrypto);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  console.log("✔ Geração com crypto.getRandomValues.");
}

{
  const id = createUuid(null, () => 0.5);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  console.log("✔ Alternativa para contexto sem Web Crypto.");
}

{
  const id = createUuid({
    randomUUID: () => "123e4567-e89b-42d3-a456-426614174000",
    getRandomValues: (bytes: Uint8Array) => bytes,
  } as unknown as Crypto & { randomUUID?: () => string });
  assert.equal(id, "123e4567-e89b-42d3-a456-426614174000");
  console.log("✔ Usa crypto.randomUUID quando disponível.");
}

console.log("🎉 Todos os testes de UUID passaram.");
