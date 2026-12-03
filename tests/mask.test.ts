import { describe, expect, it } from "vitest";
import { maskValue } from "../src/utils/mask.ts";

describe("maskValue", () => {
  it("masks long sensitive values", () => {
    expect(maskValue("apiKey", "sk-1234567890abcd")).toBe("sk-1****abcd");
    expect(maskValue("token", "abcdefghij")).toBe("abcd****ghij");
  });

  it("masks short sensitive values entirely", () => {
    expect(maskValue("secret", "short")).toBe("***");
  });

  it("keeps non-sensitive values", () => {
    expect(maskValue("region", "cn")).toBe("cn");
  });
});
