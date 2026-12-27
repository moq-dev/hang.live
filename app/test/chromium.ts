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
	// Headless Chromium can fail WebGL2 setup from a desktop Wayland session ("BindToCurrentSequence failed").
	const dropWayland = platform === "linux" && Object.hasOwn(environment, "WAYLAND_DISPLAY");
	const shortenSocketPath = socketPathTooLong(platform, tmpdir);
	if (!dropWayland && !shortenSocketPath) return environment;
	const result = { ...environment };
	if (dropWayland) delete result.WAYLAND_DISPLAY;
	if (shortenSocketPath) {
		Fs.accessSync("/tmp/", Fs.constants.W_OK | Fs.constants.X_OK);
		result.TMPDIR = "/tmp";
	}
	return result;
}
