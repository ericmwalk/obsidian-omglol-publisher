// Frontmatter values can be anything YAML allows. This reads one as text:
// strings, numbers and booleans come through, anything else (a list or a
// nested object) becomes "" instead of "[object Object]".
export function textValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}
