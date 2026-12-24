import Layout from "./layout/web";

// The privacy policy page.
export default function Privacy() {
	return (
		<Layout>
			<div class="max-w-4xl mx-auto px-6 py-12">
				<h1 class="text-3xl font-bold mb-8">Privacy Policy</h1>
				<p class="text-sm text-gray-600 mb-8">Last Updated: December 23, 2026</p>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Philosophy
					</h2>
					<p>
						We believe in the right to privacy. Have fun and be weird; you're not being judged (by us at
						least).
					</p>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						What We Collect
					</h2>
					<p class="mb-4">We collect minimal information to provide our service:</p>
					<ul class="list-disc pl-6 space-y-2">
						<li>
							<strong>No Accounts</strong>: There is no sign-in. Each browser tab joins with a random
							guest identity, and we keep no record of it on our servers.
						</li>
						<li>
							<strong>Browser Storage</strong>: Your display name, avatar, and preferences (such as your
							chosen camera, microphone, and volume) are stored in your browser's local storage until you
							clear site data.
						</li>
						<li>
							<strong>Relay Cache</strong>: Relays cache what you share so others can catch up. Someone
							joining can replay up to 30 seconds of your video and audio, chat from the last 10 seconds,
							your current tile positions, and your name and avatar from up to a day before.
						</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						What We Don't Collect
					</h2>
					<p class="mb-4">We do not:</p>
					<ul class="list-disc pl-6 space-y-2">
						<li>Store any video/audio/conversations</li>
						<li>Collect payment or billing information</li>
						<li>Track your activity across sites or build profiles of visitors</li>
						<li>Use cookies for tracking or advertising</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						How We Use Your Information
					</h2>
					<p class="mb-4">Your name and avatar are only displayed to other participants in your hangs.</p>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Data Storage
					</h2>
					<ul class="list-disc pl-6 space-y-2">
						<li>
							We keep no account or profile data on our servers, only the operational logs described below
						</li>
						<li>Your name, avatar, and preferences are stored locally in your browser</li>
						<li>
							Video, audio, chat, tile positions, names, and avatars pass through the relay cache
							described above
						</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Service Providers
					</h2>
					<p class="mb-4">
						These services handle data on our behalf so hang.live can work and we can see how it is used:
					</p>
					<ul class="list-disc pl-6 space-y-2">
						<li>
							<strong>Cloudflare</strong> hosts the website and its room-token Worker. Cloudflare
							processes your requests, including your IP address, and the Worker keeps operational logs.
						</li>
						<li>
							<strong>Cloudflare Web Analytics</strong> counts page views and measures page performance in
							aggregate. It sets no cookies and does not track you across sites or build visitor profiles.
						</li>
						<li>
							<strong>MoQ relays</strong> (<code>cdn.moq.dev</code>) carry everything you share in a hang:
							video, audio, screen shares, chat messages, cursors, tile positions, your name, and your
							avatar. The relays forward it to other participants live and keep only the relay cache
							described above. The relays also log your IP address when you connect.
						</li>
						<li>
							<strong>The public MoQ demo relay</strong> (<code>cdn.moq.pro</code>) streams the MoQ Boy
							game offered while you are alone in a hang. Your browser connects to it only if you accept,
							which shares your IP address. The buttons you press are sent there publicly under a random
							ID, without your name or anything else from the hang.
						</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Data Sharing
					</h2>
					<ul class="list-disc pl-6 space-y-2">
						<li>
							Everything you share in a hang, including your name and avatar, goes to everyone else in it
						</li>
						<li>We do not sell or rent your information</li>
						<li>The service providers above process it only to run hang.live and measure its traffic</li>
						<li>We do not display ads or work with advertisers</li>
						<li>Beyond that, we only disclose information if required by law</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Hang Privacy
					</h2>
					<ul class="list-disc pl-6 space-y-2">
						<li>All hangs are public to anyone with the URL</li>
						<li>Do not share sensitive information in hangs</li>
						<li>We do not monitor or moderate content</li>
						<li>You control who can join by managing URL access</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Your Rights
					</h2>
					<ul class="list-disc pl-6 space-y-2">
						<li>Clear this site's data in your browser to remove everything stored locally</li>
						<li>
							Ask us anything about your data by contacting{" "}
							<a href="mailto:hello@hang.live">hello@hang.live</a>
						</li>
					</ul>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Changes to This Policy
					</h2>
					<p>We'll post changes on this page and update the date at the top.</p>
				</section>

				<section class="mb-8">
					<h2 class="text-2xl font-semibold mb-4 underline decoration-link-hue underline-offset-2">
						Contact
					</h2>
					<p>
						For questions: <a href="mailto:hello@hang.live">hello@hang.live</a>
					</p>
				</section>
			</div>
		</Layout>
	);
}
