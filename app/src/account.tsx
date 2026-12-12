import { Signal } from "@moq/signals";
import { createEffect, createMemo, createSignal, Match, onCleanup, onMount, Show, Switch } from "solid-js";
import type { JSX } from "solid-js/jsx-runtime";
import * as Api from "./api";
import AnotherOne from "./components/another-one";
import Gradient from "./components/gradient";
import Login from "./components/login";
import Profile from "./components/profile";
import Layout from "./layout/web";
import { Local } from "./room/local";
import Settings from "./settings";
import { solid } from "./util/solid";

// The account page: profile settings when signed in, a login prompt otherwise.
export function Account(): JSX.Element {
	const authenticated = solid(Api.client.authenticated);
	return (
		<Layout>
			<Show when={authenticated()} fallback={<LoginPage />}>
				<AccountLoad />
			</Show>
		</Layout>
	);
}

function AccountLoad(): JSX.Element {
	const [info, setInfo] = createSignal<Api.AccountInfo | undefined>(undefined);
	const [error, setError] = createSignal<string | undefined>(undefined);
	const [showDeleteConfirm, setShowDeleteConfirm] = createSignal(false);
	const [deleting, setDeleting] = createSignal(false);

	const handleLogout = () => {
		Api.client.logout();
	};

	const handleDeleteAccount = async () => {
		setDeleting(true);
		try {
			const response = await Api.client.routes.account.info.$delete();
			if (response.ok) {
				Api.client.logout();
			} else {
				setError("Failed to delete account. Please try again.");
			}
		} catch (e) {
			setError(`Failed to delete account: ${e}`);
		} finally {
			setDeleting(false);
			setShowDeleteConfirm(false);
		}
	};

	const loadInfo = async () => {
		try {
			const info = await Api.client.routes.account.info.$get();
			if (info.ok) {
				setInfo(await info.json());
			} else {
				setError(info.statusText);
			}
		} catch (e) {
			setError(`Failed to load account info: ${e}`);
		}
	};
	onMount(() => void loadInfo());

	return (
		<>
			<Switch>
				<Match when={error()}>
					<div class="bg-red-500/20 border border-red-400/30 rounded-2xl p-4 mb-6 text-red-300 text-center">
						Error: {error()}
					</div>
				</Match>
				<Match when={info()}>{(info) => <AccountLoaded info={info()} />}</Match>
				<Match when={true}>
					<div>Loading...</div>
				</Match>
			</Switch>

			{/* Full Width Sections */}
			<div class="space-y-6">
				{/* Action Buttons */}
				<div class="flex flex-col sm:flex-row gap-4 justify-between p-6">
					<button
						type="button"
						onClick={() => window.history.back()}
						class="px-6 py-3 bg-gray-600 hover:bg-gray-700 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer flex items-center"
					>
						<span class="icon-[mdi--arrow-left] w-4 h-4 mr-2" />
						Back
					</button>
					<div class="flex gap-4">
						<button
							type="button"
							onClick={() => setShowDeleteConfirm(true)}
							class="px-6 py-3 bg-red-800 hover:bg-red-900 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer flex items-center"
						>
							<span class="icon-[mdi--account-remove] w-4 h-4 mr-2" />
							Delete account
						</button>
						<button
							type="button"
							onClick={handleLogout}
							class="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer flex items-center"
						>
							Sign out
							<span class="icon-[mdi--logout] w-4 h-4 ml-2" />
						</button>
					</div>
				</div>
			</div>

			{/* Delete Confirmation Dialog */}
			<Show when={showDeleteConfirm()}>
				<div class="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
					<div class="bg-gray-900 border border-gray-700 rounded-2xl p-8 max-w-md mx-4">
						<h2 class="text-2xl font-bold mb-4 text-red-400">Delete Account?</h2>
						<p class="text-gray-300 mb-6">
							This action cannot be undone. Your account, profile information, and all associated data
							will be permanently deleted.
						</p>
						<div class="flex gap-4">
							<button
								type="button"
								onClick={handleDeleteAccount}
								disabled={deleting()}
								class="flex-1 px-6 py-3 bg-red-600 hover:bg-red-700 disabled:bg-red-800 disabled:opacity-50 text-white rounded-xl font-medium transition-all cursor-pointer disabled:cursor-not-allowed"
							>
								<Show when={deleting()} fallback="Yes, delete my account">
									<div class="flex items-center justify-center gap-2">
										<div class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
										Deleting...
									</div>
								</Show>
							</button>
							<button
								type="button"
								onClick={() => setShowDeleteConfirm(false)}
								disabled={deleting()}
								class="flex-1 px-6 py-3 bg-gray-600 hover:bg-gray-700 disabled:opacity-50 text-white rounded-xl font-medium transition-all cursor-pointer disabled:cursor-not-allowed"
							>
								Cancel
							</button>
						</div>
					</div>
				</div>
			</Show>
		</>
	);
}

function AccountLoaded(props: { info: Api.AccountInfo }): JSX.Element {
	const [info, setInfo] = createSignal(props.info);
	const [name, setName] = createSignal<string | undefined>(props.info.name);
	const [avatar, setAvatar] = createSignal<File | string | undefined>(props.info.avatar);
	const [saving, setSaving] = createSignal(false);
	const [message, setMessage] = createSignal<{ type: "success" | "error"; text: string } | undefined>(undefined);
	const [randomClicks, setRandomClicks] = createSignal(0);

	// Preview edits on private signals; the shared account settings change only on save.
	const local = new Local({
		name: new Signal<string | undefined>(props.info.name),
		avatar: new Signal<string | undefined>(props.info.avatar),
	});
	onCleanup(() => local.close());

	// The avatar to display: one object URL per chosen file, revoked when replaced or unmounted.
	const currentAvatarUrl = createMemo(() => {
		const a = avatar();
		if (!(a instanceof File)) return a;
		const url = URL.createObjectURL(a);
		onCleanup(() => URL.revokeObjectURL(url));
		return url;
	});

	// Update preview signals when local state changes
	createEffect(() => {
		local.name.set(name() ?? "");
		local.avatar.set(currentAvatarUrl());
	});

	const avatarChanged = createMemo(() => {
		return avatar() !== info().avatar;
	});

	const nameChanged = createMemo(() => {
		return name() !== info().name;
	});

	const changed = createMemo(() => {
		return nameChanged() || avatarChanged();
	});

	const handleBeforeUnload = (e: BeforeUnloadEvent) => {
		// Show the unsaved changes warning
		if (changed()) {
			e.preventDefault();
		}
	};

	window.addEventListener("beforeunload", handleBeforeUnload);
	onCleanup(() => {
		window.removeEventListener("beforeunload", handleBeforeUnload);
	});

	const handleAvatarUpload = (event: Event) => {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];

		if (!file) return;

		// Validate file type
		if (!(Api.avatarTypes as readonly string[]).includes(file.type)) {
			setMessage({ type: "error", text: "Choose a PNG, JPEG, GIF, or WebP image" });
			return;
		}

		// Validate file size (max 5MB)
		if (file.size > 5 * 1024 * 1024) {
			setMessage({ type: "error", text: "Image must be smaller than 5MB" });
			return;
		}

		// Store the file for upload
		setAvatar(file);
	};

	const handleSaveChanges = async () => {
		setSaving(true);
		setMessage(undefined);

		const submitted = name();
		const submittedAvatar = avatar();
		try {
			// Make single request to the unified endpoint
			const response = await Api.client.routes.account.info.$put({
				form: {
					// Only send what changed, so a provider name shorter than the rules allows can't block an avatar save.
					name: nameChanged() ? name() : undefined,
					avatar: avatarChanged() ? avatar() : undefined,
				},
			});

			if (!response.ok) {
				throw new Error(response.statusText);
			}

			const updatedInfo = await response.json();
			setInfo(updatedInfo);
			// Show the saved avatar and the name as the API stored it (trimmed), unless either was edited mid-save.
			if (avatar() === submittedAvatar) setAvatar(updatedInfo.avatar);
			if (name() === submitted) setName(updatedInfo.name);

			// Update the global SettingsStore after successful save
			Settings.account.name.set(updatedInfo.name);
			Settings.account.avatar.set(updatedInfo.avatar);

			setMessage({ type: "success", text: "Changes saved" });
		} catch (e) {
			setMessage({ type: "error", text: `Something went wrong. Try again? ${e}` });
		} finally {
			setSaving(false);
		}
	};

	const handleResetChanges = () => {
		setName(info().name);
		setAvatar(info().avatar);
	};

	// Match the API's name rules so Save never sends a name it will reject.
	const nameError = createMemo(() => {
		if (!nameChanged()) return undefined;
		const result = Api.nameSchema.safeParse(name() ?? "");
		return result.success ? undefined : "Use 4 to 100 characters.";
	});

	const canSave = () => {
		return changed() && !nameError();
	};

	const handleRandomAvatar = () => {
		setRandomClicks((prev) => prev + 1);

		const old = avatar();

		while (true) {
			const randomUrl = Api.randomAvatar();
			if (randomUrl === old) continue;
			setAvatar(randomUrl);
			break;
		}
	};

	const handleRandomName = () => {
		const current = name();

		while (true) {
			const newName = Api.randomName();
			if (newName !== current) {
				setName(newName);
				break;
			}
		}
	};

	createEffect(() => {
		if (changed()) {
			setMessage(undefined);
		}
	});

	return (
		<>
			{/* Profile Section - Two Column Layout */}
			<div class="flex flex-wrap gap-6 mb-8 items-start">
				{/* Form Controls */}
				<div class="flex-1 min-w-[300px] grow space-y-6">
					{/* Avatar Section */}
					<div class="bg-gray-900/30 rounded-2xl p-6 border border-gray-800 w-full">
						<h3 class="text-xl font-semibold mb-4">Avatar</h3>
						<div class="space-y-4">
							<div class="flex flex-col gap-3">
								<div class="flex gap-2 relative">
									<label class="flex-1">
										<input
											type="file"
											accept={Api.avatarTypes.join(",")}
											onChange={handleAvatarUpload}
											class="hidden"
										/>
										<span
											class="inline-flex items-center gap-2 px-6 py-3 text-white rounded-xl cursor-pointer transition-all transform hover:scale-105 font-medium w-full justify-center"
											style={{
												background: Gradient(),
												"text-shadow": "0 0 2px rgba(0, 0, 0, 0.8)",
											}}
										>
											<span
												class="icon-[mdi--upload] w-4 h-4"
												style={{ filter: "drop-shadow(0 0 1px rgba(0, 0, 0, 0.8))" }}
											/>
											{currentAvatarUrl() ? "Choose new avatar" : "Choose an avatar"}
										</span>
									</label>
									<Show when={currentAvatarUrl()}>
										<div class="relative">
											<button
												type="button"
												onClick={handleRandomAvatar}
												class="px-4 py-3 bg-gray-600 hover:bg-gray-700 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer"
											>
												Random
											</button>

											<AnotherOne clicks={randomClicks} />
										</div>
									</Show>
								</div>
							</div>
							<p class="text-sm text-gray-400">Your friends will judge you, keep it clean.</p>
							<Show when={avatarChanged()}>
								<div class="text-sm text-yellow-400 flex items-center gap-2">
									<div class="w-2 h-2 bg-yellow-400 rounded-full" />
									Unsaved changes
								</div>
							</Show>
						</div>
					</div>

					{/* Display Name Section */}
					<div class="bg-gray-900/30 rounded-2xl p-6 border border-gray-800">
						<h3 class="text-xl font-semibold mb-4">Display name</h3>
						<div class="space-y-3">
							<div class="flex gap-2">
								<input
									type="text"
									value={name()}
									onInput={(e) => {
										setName(e.currentTarget.value);
									}}
									placeholder="Enter your name"
									class="flex-1 px-4 py-3 bg-black/50 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/20 transition-all"
								/>
								<button
									type="button"
									onClick={handleRandomName}
									class="px-4 py-3 bg-gray-600 hover:bg-gray-700 text-white rounded-xl font-medium transition-all transform hover:scale-105 cursor-pointer"
								>
									Random
								</button>
							</div>
							<Show when={nameError()}>{(error) => <p class="text-sm text-red-400">{error()}</p>}</Show>
							<p class="text-sm text-gray-400">
								How you'll appear to others. You don't have to use a <i>real name</i>, mix it up.
							</p>
							<Show when={nameChanged()}>
								<div class="text-sm text-yellow-400 flex items-center gap-2">
									<div class="w-2 h-2 bg-yellow-400 rounded-full" />
									Unsaved changes
								</div>
							</Show>
						</div>
					</div>
				</div>

				{/* Preview Panel using Profile component */}
				<div class="flex-1 min-w-[300px] grow bg-gray-900/30 rounded-2xl border border-gray-800 p-6">
					<Profile local={local} />

					{/* Save Changes Button - appears below preview when there are changes */}
					<div class="mt-6 w-full max-w-sm mx-auto">
						<div
							class={`transition-all duration-500 ease-in-out overflow-hidden ${
								changed() ? "opacity-100 max-h-32" : "opacity-0 max-h-0"
							}`}
						>
							<div class="flex gap-2 p-2">
								<button
									type="button"
									onClick={handleSaveChanges}
									disabled={saving() || !canSave()}
									class="flex-1 px-4 py-3 text-white rounded-xl font-medium transition-all transform hover:scale-105 disabled:hover:scale-100 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
									style={{
										background: !saving() && canSave() ? Gradient() : "rgb(75, 85, 99)",
										"text-shadow": !saving() && canSave() ? "0 0 2px rgba(0, 0, 0, 0.8)" : "none",
									}}
								>
									<Show when={saving()} fallback="Save">
										<div class="flex items-center justify-center gap-2">
											<div class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
											Saving...
										</div>
									</Show>
								</button>
								<button
									type="button"
									onClick={handleResetChanges}
									disabled={saving() || !changed()}
									class="px-4 py-3 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 text-white rounded-xl font-medium transition-all transform hover:scale-105 disabled:hover:scale-100 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
								>
									Reset
								</button>
							</div>
						</div>
					</div>

					{/* Message */}
					<Show when={message()}>
						<div
							class="rounded-2xl p-4 text-center mt-4 w-full"
							classList={{
								"bg-green-500/20 text-green-300 border border-green-400/30":
									message()?.type === "success",
								"bg-red-500/20 text-red-300 border border-red-400/30": message()?.type === "error",
							}}
						>
							{message()?.text}
						</div>
					</Show>
				</div>
			</div>
		</>
	);
}

function LoginPage(): JSX.Element {
	return (
		<main class="flex items-center justify-center">
			<div class="w-full max-w-md">
				{/* Title */}
				<div class="text-center mb-8">
					<div class="font-semibold mb-6 text-center text-gray-400">ready to join?</div>
				</div>

				{/* Login buttons */}
				<Login />
			</div>
		</main>
	);
}
