const SENSITIVE_KEY_PATTERN = /key|token|secret|password|credential/i;

export function maskValue(key: string, value: string): string {
  if (!SENSITIVE_KEY_PATTERN.test(key)) {
    return value;
  }

  if (value.length <= 8) {
    return "***";
  }

  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}
