import * as Fs from "node:fs";
import * as Process from "node:process";

// Linux sockaddr_un.sun_path has 108 bytes including the terminating NUL.
function socketPathTooLong(platform: NodeJS.Platform, tmpdir: string | undefined): boolean {
	if (platform !== "linux" || !tmpdir) return false;
	const directory = tmpdir.replace(/\/+$/, "");
	return Buffer.byteLength(`${directory}/org.chromium.Chromium.XXXXXX/SingletonSocket`) >= 108;
}

export function chromiumEnvironment(
	environment: NodeJS.ProcessEnv = Process.env,
	platform: NodeJS.Platform = Process.platform,
): NodeJS.ProcessEnv {
	const tmpdir = environment.TMPDIR;
	if (!tmpdir || !socketPathTooLong(platform, tmpdir)) return environment;
	if (Buffer.byteLength("/tmp") >= Buffer.byteLength(tmpdir)) {
		throw new Error(`Chromium TMPDIR ${tmpdir} is too long, and /tmp is not shorter`);
	}
	Fs.accessSync("/tmp/", Fs.constants.W_OK | Fs.constants.X_OK);
	return { ...environment, TMPDIR: "/tmp" };
}
