import { writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface, type Interface } from "node:readline";
import { createDemoResponse, parseInput, streamText } from "./chat.ts";

export interface ChatSessionOptions {
  profile: string;
  workingDir: string;
  input: NodeJS.ReadableStream;
  write: (chunk: string) => void;
  isInteractive: boolean;
}

const HELP_TEXT = `可用命令:
  /help   显示帮助
  /clear  清空当前会话上下文
  /exit   退出
输入普通文本即可对话；输入「写文件」会触发一次写入审批演示。
`;

export async function runChatSession(
  options: ChatSessionOptions,
): Promise<void> {
  const { workingDir, input, write } = options;
  const rl = createInterface({ input, terminal: false });
  const lines = createLineReader(rl);
  let closed = false;
  let streaming = false;
  let idleSigint = false;
  let abort = new AbortController();

  const onSigint = () => {
    if (streaming) {
      abort.abort();
      return;
    }
    if (idleSigint) {
      closed = true;
      rl.close();
      return;
    }
    idleSigint = true;
    write("\n再按一次 Ctrl-C 退出，或输入 /exit。\n");
  };
  process.on("SIGINT", onSigint);

  write("alent M2 Demo（mock agent，不调用真实模型）\n");
  write(HELP_TEXT);
  write("\n");

  try {
    while (!closed) {
      idleSigint = false;
      write("› ");
      const line = await lines.next();
      if (line === null) {
        break;
      }

      const parsed = parseInput(line);
      if (parsed.kind === "empty") {
        continue;
      }
      if (parsed.kind === "exit") {
        break;
      }
      if (parsed.kind === "clear") {
        write("上下文已清空。\n");
        continue;
      }
      if (parsed.kind === "help") {
        write(HELP_TEXT);
        continue;
      }
      if (parsed.kind === "unknown") {
        write(`未知命令：${parsed.command}。输入 /help 查看可用命令。\n`);
        continue;
      }

      abort = new AbortController();
      const response = createDemoResponse(parsed.text);
      write("alent› ");
      streaming = true;
      const completed = await streamText(response.text, {
        write,
        delayMs: options.isInteractive ? 12 : 0,
        signal: abort.signal,
      });
      streaming = false;

      if (!completed) {
        write("\n已取消当前回复。\n");
        continue;
      }

      if (response.proposal === undefined) {
        write("\n");
        continue;
      }

      write("\n");
      const target = path.resolve(workingDir, response.proposal.path);
      write(`建议写入: ${target}\n`);
      write(`${response.proposal.content}\n`);

      write("批准写入? [y/N] ");
      const answer = await lines.next();
      const approved = (answer ?? "").trim().toLowerCase().startsWith("y");
      if (!approved) {
        write("已取消，未写入任何文件。\n");
        continue;
      }

      writeFileSync(target, response.proposal.content);
      write("已写入。\n");
      await streamText(
        `文件已写入 ${response.proposal.path}。你可以继续输入，或 /exit 退出。`,
        {
          write,
          delayMs: options.isInteractive ? 12 : 0,
          signal: abort.signal,
        },
      );
      write("\n");
    }
  } finally {
    process.off("SIGINT", onSigint);
    lines.close();
    write("再见。\n");
  }
}

function createLineReader(rl: Interface): {
  next: () => Promise<string | null>;
  close: () => void;
} {
  const queue: string[] = [];
  const waiters: Array<(line: string | null) => void> = [];
  let closed = false;

  rl.on("line", (line) => {
    const waiter = waiters.shift();
    if (waiter === undefined) {
      queue.push(line);
      return;
    }
    waiter(line);
  });
  rl.on("close", () => {
    closed = true;
    for (const waiter of waiters.splice(0)) {
      waiter(null);
    }
  });

  return {
    next: () => {
      const line = queue.shift();
      if (line !== undefined) {
        return Promise.resolve(line);
      }
      if (closed) {
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        waiters.push(resolve);
      });
    },
    close: () => {
      rl.close();
    },
  };
}
