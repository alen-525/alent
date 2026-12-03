import { maskValue } from "../utils/mask.ts";

export function formatConfigEntries(
  values: Record<string, string>,
  sources: Record<string, string>,
): string[] {
  return Object.keys(values)
    .sort()
    .map(
      (key) =>
        `  ${key} = ${maskValue(key, values[key] ?? "")} (${sources[key] ?? "unknown"})`,
    );
}
