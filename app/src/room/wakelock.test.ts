import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Signal } from "@moq/signals";
import { WakeLock } from "./wakelock";

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const original = Object.getOwnPropertyDescriptor(navigator, "wakeLock");

afterEach(() => {
	if (original) Object.defineProperty(navigator, "wakeLock", original);
	else Reflect.deleteProperty(navigator, "wakeLock");
});

function install(request?: (type: "screen") => Promise<{ release(): Promise<void> }>) {
	Object.defineProperty(navigator, "wakeLock", { configurable: true, value: request && { request } });
}

test.each(["idle", "close"])("a request granted after %s immediately releases its lock", async (stop) => {
	const active = new Signal(true);
	const release = mock(async () => {});
	const grant = Promise.withResolvers<{ release(): Promise<void> }>();
	const request = mock(() => grant.promise);
	install(request);
	const lock = new WakeLock(active);
	await settle();
	expect(request).toHaveBeenCalledTimes(1);
	if (stop === "close") lock.close();
	else active.set(false);
	await settle();
	grant.resolve({ release });
	await settle();
	expect(release).toHaveBeenCalledTimes(1);
	lock.close();
	expect(release).toHaveBeenCalledTimes(1);
});

test("missing support and policy denials are quiet and a later call can still acquire", async () => {
	const errors = spyOn(console, "error").mockImplementation(() => {});
	try {
		const active = new Signal(true);
		install();
		const missing = new WakeLock(active);
		await settle();
		missing.close();

		const release = mock(async () => {});
		const request = mock(async () => ({ release })).mockRejectedValueOnce(
			new DOMException("blocked", "NotAllowedError"),
		);
		install(request);
		const lock = new WakeLock(active);
		await settle();
		active.set(false);
		await settle();
		expect(release).not.toHaveBeenCalled();
		active.set(true);
		await settle();
		lock.close();
		expect(request).toHaveBeenCalledTimes(2);
		expect(release).toHaveBeenCalledTimes(1);
		expect(errors).not.toHaveBeenCalled();
	} finally {
		errors.mockRestore();
	}
});
