// Shared by the local preview and the worker. People still need to check for names and personal details.
export function includesPrivateData(text) {
  const normal = text.normalize('NFKC');
  const plain = normal.replace(/[\p{Cf}\p{Cc}\p{Z}]/gu, '');
  return /(?:https?|wss?|guandan):|www\.|#(?:r=|join)|@/i.test(plain)
    || /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i.test(normal)
    || /(?:\d{1,3}\.){3}\d{1,3}|(?:[\da-f]{0,4}:){3,}|[\da-f]*::[\da-f]+|[a-z0-9_-]{22,}/i.test(normal)
    || /(?:\+?\d[\s().-]*){9,}/.test(normal)
    || /[\p{Cc}\p{Cf}]/u.test(text.replace(/[\n\r\t]/g, ''));
}
