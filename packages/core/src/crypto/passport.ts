/*
 * Passport encryption at rest: AES-256-GCM using Web Crypto, key derived as
 * SHA-256(PASSPORT_ENC_KEY), random 12-byte IV, stored as "v1:iv:cipher".
 * Only server code calls this; plaintext is never logged or sent to an LLM.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function deriveKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.trim().length < 8) {
    throw new Error("PASSPORT_ENC_KEY is missing or too short");
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptPassport(passport: string, secret: string): Promise<string> {
  const cleaned = passport.trim();
  if (!cleaned) throw new Error("Passport number is empty");
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(cleaned),
  );
  return `v1:${toBase64(iv)}:${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptPassport(payload: string, secret: string): Promise<string> {
  const parts = payload.split(":");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Unsupported encrypted passport format");
  }
  const key = await deriveKey(secret);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(parts[1]) },
      key,
      fromBase64(parts[2]),
    );
    return decoder.decode(plain);
  } catch {
    throw new Error("Could not decrypt passport number");
  }
}
