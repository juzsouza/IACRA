/**
 * Gera identificadores compatíveis com versões antigas do Safari.
 * Usa crypto.randomUUID quando disponível, depois getRandomValues e,
 * como último recurso para contextos sem Web Crypto, aleatoriedade local.
 */
type CryptoWithOptionalRandomUUID = Crypto & { randomUUID?: () => string };

export function createUuid(
  cryptoSource?: CryptoWithOptionalRandomUUID | null,
  random: () => number = Math.random,
): string {
  const cryptoApi =
    cryptoSource === undefined
      ? (typeof window !== "undefined" ? (window.crypto as CryptoWithOptionalRandomUUID) : null)
      : cryptoSource;

  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    return [
      hex.slice(0, 4).join(""),
      hex.slice(4, 6).join(""),
      hex.slice(6, 8).join(""),
      hex.slice(8, 10).join(""),
      hex.slice(10, 16).join(""),
    ].join("-");
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const value = Math.floor(random() * 16);
    return (character === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}
