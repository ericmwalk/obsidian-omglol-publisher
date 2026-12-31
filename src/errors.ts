// Turns anything caught in a catch block into readable text for a notice,
// so a thrown non-Error never shows up as "[object Object]".
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    const json = JSON.stringify(error);
    if (json && json !== "{}") return json;
  } catch {
    // circular or otherwise unserializable: fall through
  }
  return "Unknown error";
}
