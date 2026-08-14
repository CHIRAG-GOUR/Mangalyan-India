/**
 * Bundles and runs the headless simulation tests.
 *
 * The simulation sources use bundler-style extensionless imports, which Node's
 * ESM resolver will not follow, so we bundle with rolldown (Vite 8's bundler,
 * already installed) and execute the result.
 *
 * Usage: node scripts/run-sim-tests.mjs [entry]
 */

import { rolldown } from "rolldown";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const entry = resolve(process.argv[2] ?? "src/sim/__tests__/ascent.test.ts");
const dir = await mkdtemp(join(tmpdir(), "mangalyaan-sim-"));
const outfile = join(dir, "tests.mjs");

try {
  const bundle = await rolldown({
    input: entry,
    platform: "node",
    resolve: {
      extensions: [".ts", ".tsx", ".js", ".mjs"],
      alias: { "@": resolve("src") },
    },
    // Node builtins stay external so `node:assert` resolves normally.
    external: [/^node:/],
  });
  await bundle.write({ file: outfile, format: "esm" });
  await bundle.close();

  await import(pathToFileURL(outfile).href);
} finally {
  await rm(dir, { recursive: true, force: true });
}
