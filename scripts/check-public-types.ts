// Type-checks the app against the declarations each `@moq/*` package publishes, which drop every `@internal` symbol,
// since the workspace otherwise resolves those packages to their raw source.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

interface Manifest {
	name: string;
	exports: Record<string, string | { types: string }>;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
}

const root = resolve(import.meta.dir, "..");
const read = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

async function tsc(...args: string[]): Promise<{ ok: boolean; output: string }> {
	const child = Bun.spawn([process.execPath, "x", "--no-install", "tsc", ...args], { cwd: root, stderr: "inherit" });
	const output = await new Response(child.stdout).text();
	return { ok: (await child.exited) === 0, output: `tsc ${args.join(" ")}\n${output}` };
}

// Every workspace package the app reaches, since one package's declarations import another's. That includes
// devDependencies, which hold the private packages a published one bundles.
const packages = new Map<string, Manifest>();
const queue = [join(root, "app")];
for (let dir = queue.pop(); dir; dir = queue.pop()) {
	const manifest = read(dir);
	for (const [name, version] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
		if (!version.startsWith("workspace:")) continue;
		const source = join(root, "moq/js", name.replace("@moq/", ""));
		if (packages.has(source)) continue;
		packages.set(source, read(source));
		queue.push(source);
	}
}

// Emit into each package's own ignored dist/, as its release build does, so its declarations still resolve its own
// dependencies. A package without a build config is a tool or already ships written declarations.
// @moq/msf names the types of bun without declaring them, so look in the app too.
const typeRoots = (dir: string) => [dir, join(root, "app")].map((base) => join(base, "node_modules/@types")).join();
const paths: Record<string, string[]> = {};
const emits: Promise<{ ok: boolean; output: string }>[] = [];
for (const [source, { name, exports }] of packages) {
	const config = join(source, "tsconfig.build.json");
	if (!existsSync(config)) continue;
	const dist = join(source, "dist");
	rmSync(dist, { recursive: true, force: true });
	const options = ["--declaration", "--emitDeclarationOnly", "--declarationMap", "false", "--stripInternal"];
	emits.push(tsc("-p", config, "--outDir", dist, "--typeRoots", typeRoots(source), ...options));
	for (const [subpath, target] of Object.entries(exports)) {
		if (typeof target !== "string" || !/\.tsx?$/.test(target)) continue;
		paths[name + subpath.slice(1)] = [join(dist, target.replace(/^\.\/src\//, "").replace(/\.tsx?$/, ".d.ts"))];
	}
}
const failed = (await Promise.all(emits)).filter(({ ok }) => !ok);
if (failed.length > 0) {
	console.error(failed.map(({ output }) => output).join("\n"));
	process.exit(1);
}

// Inside app/node_modules, so `types` resolve as they do for app/tsconfig.json.
const project = join(root, "app/node_modules/.public-types/tsconfig.json");
mkdirSync(dirname(project), { recursive: true });
writeFileSync(
	project,
	JSON.stringify({
		extends: join(root, "app/tsconfig.json"),
		compilerOptions: { paths, rootDir: root },
		include: ["src", "worker", "dev", "test"]
			.map((dir) => join(root, "app", dir))
			.concat(join(root, "moq/js/common/worklet.d.ts")),
	}),
);
const { ok, output } = await tsc("-p", project, "--listFiles");
const lines = output.split("\n");
const errors = lines.filter((line) => !line.startsWith("/"));
// TypeScript falls back to a package's source when `paths` misses it, which would hide its internal symbols again.
const leaked = lines.filter((line) => /^\/.*\/moq\/js\/[^/]+\/src\//.test(line));
if (leaked.length > 0) errors.push("these resolved to MoQ source instead of public declarations:", ...leaked);
if (!ok || leaked.length > 0) {
	console.error(errors.join("\n"));
	process.exit(1);
}
