/*
 * Guard test: destination names and other seeded data must live ONLY in
 * supabase/seed.sql (and test fixtures), never as literals in apps/ or packages/.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SCAN_DIRS = ["apps", "packages"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".css"]);
const SKIP_DIRS = new Set(["node_modules", ".next", "__tests__", "dist", "build", "coverage"]);
const SKIP_FILES = new Set(["next-env.d.ts"]);

const FORBIDDEN =
  /\b(Vietnam|Hanoi|Ha Noi|Hue|Hoi An|Ho Chi Minh|Ha Long|Ninh Binh|Da Nang|Da Lat|Nha Trang|Phu Quoc|Saigon|VND)\b/i;

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      walk(fullPath, files);
    } else if (EXTENSIONS.has(extname(entry)) && !SKIP_FILES.has(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("no hardcoded destination data", () => {
  it("finds no destination or currency literals under apps/ or packages/", () => {
    const violations: string[] = [];
    for (const dir of SCAN_DIRS) {
      for (const file of walk(join(ROOT, dir))) {
        const lines = readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, index) => {
          if (FORBIDDEN.test(line)) {
            violations.push(`${file.replace(ROOT, "")}:${index + 1}: ${line.trim().slice(0, 120)}`);
          }
        });
      }
    }
    expect(violations).toEqual([]);
  });
});
