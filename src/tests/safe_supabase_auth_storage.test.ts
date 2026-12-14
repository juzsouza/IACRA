import assert from "node:assert/strict";
import { createSafeSupabaseAuthStorage } from "../lib/safeSupabaseAuthStorage";

const stored = new Map<string, string>();
let failWrites = false;
let failRemovals = false;
const mockStorage = {
  getItem(key: string) {
    return stored.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    if (failWrites) {
      const error = new Error("Storage quota exceeded");
      error.name = "QuotaExceededError";
      throw error;
    }
    stored.set(key, value);
  },
  removeItem(key: string) {
    if (failRemovals) {
      const error = new Error("Storage access denied");
      error.name = "SecurityError";
      throw error;
    }
    stored.delete(key);
  },
};

const storage = createSafeSupabaseAuthStorage(() => mockStorage);

storage.setItem("auth-token", "persisted-session");
assert.equal(storage.getItem("auth-token"), "persisted-session");
assert.equal(stored.get("auth-token"), "persisted-session");

failWrites = true;
storage.setItem("auth-token", "in-memory-session");
assert.equal(
  storage.getItem("auth-token"),
  "in-memory-session",
  "A quota failure should keep the new session available in memory.",
);
assert.equal(
  stored.get("auth-token"),
  "persisted-session",
  "The test must not erase or replace an existing persisted value when the write fails.",
);

failWrites = false;
failRemovals = true;
storage.removeItem("auth-token");
assert.equal(
  storage.getItem("auth-token"),
  null,
  "A failed removal should not expose an older token again in the current tab.",
);
assert.equal(
  stored.get("auth-token"),
  "persisted-session",
  "The fallback must not delete persisted data when storage rejects the operation.",
);

const memoryOnlyStorage = createSafeSupabaseAuthStorage(() => null);
memoryOnlyStorage.setItem("temporary-session", "session");
assert.equal(memoryOnlyStorage.getItem("temporary-session"), "session");
memoryOnlyStorage.removeItem("temporary-session");
assert.equal(memoryOnlyStorage.getItem("temporary-session"), null);

console.log("Supabase auth storage: fallback de memória validado.");
