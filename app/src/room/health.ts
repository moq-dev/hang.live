/** Health grades for the Inspect MoQ HUD: each tile's own counters diffed and graded by MoQ's `Health`. */

import { Duration, now } from "@moq/clock";
import { Echo, Health, Report, Stats } from "@moq/hang";
import type * as Moq from "@moq/net";
import type { RenditionInfo } from "@moq/publish";
import { type Effect, type Getter, Signal } from "@moq/signals";
import { formatMillis } from "@moq/ui";

// What a grade reads of the connection. Reading either asks for its updates, so only a live grade does.
type Link = { [K in "probe" | "sample"]: Pick<Moq.Connection[K], "peek" | "subscribe"> };

/** A remote broadcast, or the game, to grade by what we received of it. */
interface Watched {
	role: "watch" | "game";
	name: Moq.Path.Valid;
	connection: Link;
	feedback(): Record<string, Echo.RenditionInput>;
}

/** A broadcast of ours to grade by what we sent of it. */
interface Published {
	role: "publish";
	name: Getter<Moq.Path.Valid>;
	connection: Link;
	broadcast: { out: { renditions?: Getter<ReadonlyMap<string, RenditionInfo>> } };
}

/** The counters of each of our renditions that is in the catalog, by catalog ID. */
export function sent(broadcast: Published["broadcast"]): Record<string, Stats.RenditionInput> {
	const renditions: [string, Stats.RenditionInput][] = [];
	for (const [id, rendition] of broadcast.out.renditions?.peek() ?? []) {
		const stats = rendition.stats.peek();
		if (stats && rendition.config.peek() !== undefined) renditions.push([id, stats]);
	}
	return Object.fromEntries(renditions);
}

/** Grade `source` now and every `Report.INTERVAL` until `effect` closes. Nothing it reads leaves this browser. */
export function grade(effect: Effect, source: Watched | Published): Getter<Health.Health> {
	const started = now();
	const { probe, sample } = source.connection;
	effect.cleanup(probe.subscribe(() => {}));

	if (source.role !== "publish") {
		const read = () => ({
			observer: { path: source.name },
			snapshot: Echo.SnapshotSchema.parse({
				transport: Report.transport("receive", started, probe.peek()),
				renditions: source.feedback(),
			}),
		});
		return poll(effect, read, Health.viewer);
	}

	// Loss and headroom come from the transport's own counters, which only a sender is graded on.
	effect.cleanup(sample.subscribe(() => {}));
	const read = () => ({
		observer: { path: source.name.peek() },
		snapshot: Stats.SnapshotSchema.parse({
			transport: Report.transport("send", started, probe.peek(), sample.peek()),
			renditions: sent(source.broadcast),
		}),
	});
	return poll(effect, read, Health.publisher);
}

function poll<S extends { transport?: Stats.Transport }>(
	effect: Effect,
	read: () => Health.Report<S>,
	assess: (sample: Health.Sample<S>) => Health.Health,
): Getter<Health.Health> {
	const first = (current: Health.Report<S>) => ({ current, interval: Duration.ZERO, age: Duration.ZERO });
	let previous = read();
	const health = new Signal(assess(first(previous)));
	effect.interval(() => {
		const current = read();
		health.set(assess(Health.withUptime(first(current), previous)));
		previous = current;
	}, Report.INTERVAL);
	return health;
}

/** One line of a grade's evidence. */
interface Evidence {
	/** What it measures: the connection, or a rendition's catalog ID. */
	subject: string;
	label: string;
	/** The measurement, or a dash when there is none. */
	value: string;
	verdict: Health.Verdict;
}

const LABELS: Record<Health.Input, string> = {
	rtt: "round trip",
	loss: "bytes lost",
	headroom: "send headroom",
	skipped: "frames skipped",
	late: "late frames",
	errors: "decode errors",
	stalled: "time stalled",
};

function format(input: Health.Input, value: number | undefined): string {
	if (value === undefined) return "-";
	if (input === "rtt") return formatMillis(value);
	if (input === "headroom") return `${value.toFixed(1)}x`;
	const percent = value * 100;
	return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

/** Every measurement behind `health`, the connection's first. */
export function evidence(health: Health.Health): Evidence[] {
	const subjects: [string, Health.Evidence[]][] = [
		["connection", health.transport.evidence],
		...Object.entries(health.renditions).map(([id, rendition]): [string, Health.Evidence[]] => [
			id,
			rendition.evidence,
		]),
	];
	return subjects.flatMap(([subject, inputs]) =>
		inputs.map(({ input, value, verdict }) => ({
			subject,
			label: LABELS[input],
			value: format(input, value),
			verdict,
		})),
	);
}

/** The measurement that earned a bad grade, or undefined when nothing is wrong. */
export function cause(health: Health.Health): Evidence | undefined {
	if (health.verdict !== "degraded" && health.verdict !== "unhealthy") return undefined;
	return evidence(health).find((entry) => entry.verdict === health.verdict);
}
