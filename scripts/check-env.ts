import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

interface PackageManifest {
  engines?: { node?: string };
  packageManager?: string;
}

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
) as PackageManifest;

let failed = false;

function pass(label: string): void {
  console.log(`✓ ${label}`);
}

function fail(label: string): void {
  failed = true;
  console.error(`✗ ${label}`);
}

function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

const nodeFloor = pkg.engines?.node?.replace(/^[^\d]*/, "") ?? "0";
const nodeVersion = process.versions.node;
if (compareVersions(nodeVersion, nodeFloor) >= 0) {
  pass(`Node ${nodeVersion} (>= ${nodeFloor})`);
} else {
  fail(`Node ${nodeVersion} 低于要求的 ${nodeFloor}`);
}

const pinnedPnpm = pkg.packageManager?.split("@")[1];
if (pinnedPnpm === undefined) {
  fail("package.json 缺少 packageManager 字段");
} else {
  try {
    const pnpmVersion = execFileSync("pnpm", ["--version"], {
      encoding: "utf8",
    }).trim();
    if (compareVersions(pnpmVersion, pinnedPnpm) >= 0) {
      pass(`pnpm ${pnpmVersion} (>= ${pinnedPnpm})`);
    } else {
      fail(`pnpm ${pnpmVersion} 低于要求的 ${pinnedPnpm}`);
    }
  } catch {
    fail("未找到 pnpm 命令");
  }
}

if (failed) {
  process.exit(1);
}
