type StorageMethods = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Keep settings in memory for this page if the browser blocks storage or runs out of space. */
export function createSafeStorage(getStorage: () => StorageMethods = () => globalThis.localStorage): StorageMethods {
	const memory = new Map<string, string>();
	const fallback = new Set<string>();

	// The getter itself can throw. Failed keys stay in memory until a later operation succeeds.
	function access(key: string, run: (storage: StorageMethods) => void): void {
		try {
			run(getStorage());
			fallback.delete(key);
		} catch {
			fallback.add(key);
		}
	}

	return {
		getItem(key) {
			if (fallback.has(key)) return memory.get(key) ?? null;
			try {
				const storage = getStorage();
				const value = storage.getItem(key);
				if (value === null) memory.delete(key);
				else memory.set(key, value);
				return value;
			} catch {
				fallback.add(key);
				return memory.get(key) ?? null;
			}
		},
		setItem(key, value) {
			memory.set(key, value);
			access(key, (storage) => storage.setItem(key, value));
		},
		removeItem(key) {
			memory.delete(key);
			access(key, (storage) => storage.removeItem(key));
		},
	};
}
