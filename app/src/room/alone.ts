import * as Clock from "@moq/clock";
import * as Moq from "@moq/net";
import { type Effect, type Getter, Signal } from "@moq/signals";

// How long after the last person leaves a visitor counts as alone, since they may only be reconnecting.
const REJOIN = Clock.Duration.secs(3);

/** Who else is in the room. */
interface Others {
	/** The room's broadcasts, while connected. */
	origin: Getter<Moq.Origin.Reader | undefined>;
	/** The remote participants' names, by identity. */
	names: Getter<ReadonlyMap<Moq.Path.Valid, string>>;
}

/** Run `fn` whenever nobody else is in the room, cleaning it up once someone is, until `effect` closes. */
export function whileAlone(effect: Effect, { origin, names }: Others, fn: (effect: Effect) => void) {
	// The roster starts empty, so wait for the relay's full list of who is here, once.
	const listed = new Signal(false);
	effect.run((effect) => {
		if (effect.get(listed)) return;
		const announced = effect.get(origin)?.announced(Moq.Path.empty());
		if (!announced) return;
		effect.cleanup(() => announced.close());
		// The listing counts as complete only once someone read it all.
		effect.spawn(async () => {
			while (await announced.next()) {
				// The roster reads who they are.
			}
		});
		effect.run((effect) => {
			if (effect.get(announced.synced)) listed.set(true);
		});
	});

	const alone = effect.computed((effect) => effect.get(listed) && effect.get(names).size === 0);
	let rejoin = Clock.Duration.ZERO;
	effect.run((effect) => {
		if (!effect.get(alone)) {
			// Whoever is here may only be reconnecting when they leave.
			if (effect.get(names).size > 0) rejoin = REJOIN;
			return;
		}
		// Even at once, a timer lets the roster settle on the list it just read.
		effect.timer(() => fn(effect), rejoin);
	});
}
