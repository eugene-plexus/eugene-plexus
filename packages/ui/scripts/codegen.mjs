#!/usr/bin/env node
// Regenerate TypeScript types locally from contracts/openapi/ in-process.
//
// Usage: node packages/ui/scripts/codegen.mjs

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_ROOT = resolve(__dirname, "..");
const MONOREPO_ROOT = resolve(UI_ROOT, "..", "..");
const CONTRACTS_ROOT = join(MONOREPO_ROOT, "contracts");
const GENERATED_DIR = join(UI_ROOT, "src", "generated");

const SPECS = [
  { input: "openapi/gateway.yaml", output: "gateway.ts" },
  { input: "openapi/inference-driver.yaml", output: "inference-driver.ts" },
  { input: "openapi/library.yaml", output: "library.ts" },
  { input: "openapi/agent.yaml", output: "agent.ts" },
  { input: "openapi/control.yaml", output: "control.ts" },
  { input: "openapi/tool-driver.yaml", output: "tool-driver.ts" },
  { input: "openapi/store.yaml", output: "store.ts" },
];

rmSync(GENERATED_DIR, { recursive: true, force: true });
mkdirSync(GENERATED_DIR, { recursive: true });

const indexBanner = `// Generated TypeScript types — DO NOT EDIT BY HAND.
//
// Regenerate with:
//   python scripts/codegen.py

export const SPECS_REF = "monorepo";
`;
writeFileSync(join(GENERATED_DIR, "index.ts"), indexBanner);

await Promise.all(
  SPECS.map(async ({ input, output }) => {
    const inputUrl = pathToFileURL(join(CONTRACTS_ROOT, input));
    const outputPath = join(GENERATED_DIR, output);
    const ast = await openapiTS(inputUrl);
    writeFileSync(outputPath, astToString(ast));
    console.log(`  [ui] packages/ui/src/generated/${output} <- contracts/${input}`);
  }),
);

await import("./codegen-runs.mjs");
