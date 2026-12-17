// Packs the package as it would be published (prepack builds it), installs the tarball into a
// throwaway consumer, and checks it there: what is packed, that every export loads, and that the
// types check under both bundler and nodenext resolution.
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "packages/tare");
const { name } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "tare-package-"));
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const fail = (message) => {
  console.error(`check-package: ${message}`);
  process.exitCode = 1;
};

try {
  run("pnpm", ["pack", "--pack-destination", dir], source);
  const tarball = join(
    dir,
    readdirSync(dir).find((file) => file.endsWith(".tgz")),
  );

  const packed = run("tar", ["tzf", tarball], dir).split("\n");
  for (const file of ["LICENSE", "README.md", "package.json"].concat(
    ["index", "react"].flatMap((entry) => [`dist/${entry}.js`, `dist/${entry}.d.ts`]),
  ))
    if (!packed.includes(`package/${file}`)) fail(`${file} isn't packed`);
  for (const file of packed)
    if (file.startsWith("package/src/") || file.startsWith("package/test/"))
      fail(`${file} is packed`);

  const consumer = join(dir, "consumer");
  const installed = join(consumer, "node_modules", name);
  mkdirSync(installed, { recursive: true });
  run("tar", ["xzf", tarball, "-C", installed, "--strip-components=1"]);
  // React and the types, from the workspace.
  for (const dependency of ["react", "@types"])
    symlinkSync(
      join(source, "node_modules", dependency),
      join(consumer, "node_modules", dependency),
    );

  const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
  if (JSON.stringify(manifest.exports).includes("src/")) fail("the exports still point at src");

  writeFileSync(join(consumer, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(
    join(consumer, "use.ts"),
    `import { createTare, setting, tare, type Change } from "${name}";
import { createHooks, useRead } from "${name}/react";

const ZOOM = setting("viewer/zoom", { default: { level: 1 } });
tare.start({ namespace: "consumer", storage: null });
tare.write(ZOOM, (zoom) => ({ level: zoom.level + 1 }));
const level: number = tare.read(ZOOM).level;
tare.subscribe(ZOOM, (change: Change<{ level: number }>) => change.value.level);
export const used = [level, useRead, createHooks(createTare()).useRead] as const;
// @ts-expect-error: storage needs a namespace
createTare().start({});
`,
  );

  const loaded = run(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const core = await import("${name}"), react = await import("${name}/react");
       console.log(Object.keys(core).join(","), Object.keys(react).join(","));`,
    ],
    consumer,
  ).trim();
  if (loaded !== "createTare,setting,tare createHooks,useCanRedo,useCanUndo,useRead,useReadMode")
    fail(`the exports load as ${loaded}`);

  const tsc = join(root, "node_modules/.bin/tsc");
  for (const [module, resolution] of [
    ["esnext", "bundler"],
    ["nodenext", "nodenext"],
  ])
    try {
      run(
        tsc,
        [
          "--noEmit",
          "--strict",
          "--skipLibCheck",
          "false",
          "--target",
          "es2023",
          "--lib",
          "es2023,dom",
          "--types",
          "react",
          "--module",
          module,
          "--moduleResolution",
          resolution,
          "use.ts",
        ],
        consumer,
      );
    } catch (error) {
      fail(`types don't check under ${resolution} resolution:\n${error.stdout}`);
    }

  if (!process.exitCode) console.log(`check-package: ${name} packs, loads and type-checks`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
