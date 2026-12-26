import { test } from "bun:test";
import * as Json from "@moq/json";
import * as Moq from "@moq/net";

test("button snapshot writes stay monotonic across rapid group rollovers", () => {
	const network = new Moq.Broadcast.Producer();
	const track = network.createTrack("command", { timescale: Moq.Time.Timescale.MILLI });
	if (!track) throw new Error("command track already exists");
	const commands = new Json.Snapshot.Producer<{ type: "buttons"; buttons: readonly string[] }>({ track });
	try {
		for (let index = 0; index < 300; index++) {
			commands.update(
				{ type: "buttons", buttons: index % 2 ? ["a"] : [] },
				track.atOrAfter(Moq.Time.Timestamp.fromMillis(0)),
			);
		}
	} finally {
		commands.finish();
		network.close();
	}
});
