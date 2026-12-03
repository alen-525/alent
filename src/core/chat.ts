export const DEMO_FILE_NAME = "alent-demo.txt";

export type ParsedInput =
  | { kind: "empty" }
  | { kind: "exit" }
  | { kind: "clear" }
  | { kind: "help" }
  | { kind: "unknown"; command: string }
  | { kind: "prompt"; text: string };

export interface FileProposal {
  path: string;
  content: string;
}

export interface DemoResponse {
  text: string;
  proposal?: FileProposal;
}

export interface StreamOptions {
  write: (chunk: string) => void;
  delayMs?: number;
  signal?: AbortSignal;
  chunkSize?: number;
}

const FILE_INTENT_PATTERN =
  /写文件|写入文件|写个文件|write.*file|create.*file/i;

export function parseInput(raw: string): ParsedInput {
  const text = raw.trim();
  if (text === "") {
    return { kind: "empty" };
  }
  if (text === "/exit") {
    return { kind: "exit" };
  }
  if (text === "/clear") {
    return { kind: "clear" };
  }
  if (text === "/help") {
    return { kind: "help" };
  }
  if (text.startsWith("/")) {
    return { kind: "unknown", command: text };
  }
  return { kind: "prompt", text };
}

export function createDemoResponse(input: string): DemoResponse {
  if (FILE_INTENT_PATTERN.test(input)) {
    return {
      text: `我准备把演示内容写入 ${DEMO_FILE_NAME}，请确认。`,
      proposal: {
        path: DEMO_FILE_NAME,
        content: `# alent M2 Demo\n\n这是由输入「${input}」触发的演示文件。\n`,
      },
    };
  }

  return {
    text: `收到：「${input}」。\n这是 M2 的 Demo 回复：还没有接入真实模型，只演示流式输出、/clear、/exit 和文件写入审批。`,
  };
}

export async function streamText(
  text: string,
  options: StreamOptions,
): Promise<boolean> {
  const chunkSize = options.chunkSize ?? 4;
  const delayMs = options.delayMs ?? 8;

  for (let index = 0; index < text.length; index += chunkSize) {
    if (options.signal?.aborted === true) {
      return false;
    }
    options.write(text.slice(index, index + chunkSize));
    if (delayMs > 0) {
      await delay(delayMs);
    }
  }

  return options.signal?.aborted !== true;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
