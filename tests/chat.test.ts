import { describe, expect, it } from "vitest";
import {
  createDemoResponse,
  parseInput,
  streamText,
} from "../src/core/chat.ts";

describe("parseInput", () => {
  it("parses slash commands", () => {
    expect(parseInput("/exit")).toEqual({ kind: "exit" });
    expect(parseInput("/clear")).toEqual({ kind: "clear" });
    expect(parseInput("/help")).toEqual({ kind: "help" });
    expect(parseInput("/nope")).toEqual({ kind: "unknown", command: "/nope" });
  });

  it("treats plain text as a prompt", () => {
    expect(parseInput("  hello  ")).toEqual({ kind: "prompt", text: "hello" });
  });

  it("ignores blank input", () => {
    expect(parseInput("   ")).toEqual({ kind: "empty" });
  });
});

describe("createDemoResponse", () => {
  it("replies with a demo message", () => {
    const response = createDemoResponse("hello");

    expect(response.proposal).toBeUndefined();
    expect(response.text).toContain("hello");
    expect(response.text).toContain("M2");
  });

  it("proposes a file write for file-related input", () => {
    const response = createDemoResponse("帮我写文件");

    expect(response.proposal?.path).toBe("alent-demo.txt");
    expect(response.proposal?.content).toContain("alent M2 Demo");
  });
});

describe("streamText", () => {
  it("writes the whole text", async () => {
    let output = "";
    const completed = await streamText("hello world", {
      write: (chunk) => {
        output += chunk;
      },
      delayMs: 0,
    });

    expect(completed).toBe(true);
    expect(output).toBe("hello world");
  });

  it("stops when the signal is aborted", async () => {
    const controller = new AbortController();
    let output = "";
    const completed = await streamText("abcdefgh", {
      write: (chunk) => {
        output += chunk;
        controller.abort();
      },
      delayMs: 0,
      signal: controller.signal,
    });

    expect(completed).toBe(false);
    expect(output).toBe("abcd");
  });
});
