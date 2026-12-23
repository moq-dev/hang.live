# [M] Try MoQ Boy as company for a lone visitor

## Goal

The maintainer can decide, from a working branch and its measurements, whether a visitor alone in a room should see a live MoQ Boy tile they can play. Nothing ships before that answer.

## Plan

Decided 2026-12-23 (maintainer, `/quest-yolo`): ✅ try it, with [MoQ Boy](https://moq.dev/boy) if the visitor can play it from the tile (rejected: skip it; the original proposal was the Big Buck Bunny stream, which stays the fallback).

- MoQ Boy is a public, crowd-controlled Game Boy: the game's video and audio come down as an ordinary broadcast, and a viewer's button presses go up on a broadcast of their own. Its viewer is `moq/demo/boy/src/game.ts` in the pin.
- While no one else is in the room, show the game as a tile, muted, that leaves when someone joins. Keyboard and touch input reach the game only while the visitor is using that tile, never while they type in chat or drag another one.
- Connect only once the visitor is alone in the room, and drop the connection when the tile leaves, so a busy room pays nothing. The emulator sleeps when nobody watches, so measure a cold start too.
- Anyone can press buttons, so show nothing a stranger can write, such as names or text.
- Measure the time from the landing page to the first remote frame, the added download, and the delay from a press to its effect, against opening a second tab. Check what the visitor sees when the demo is down.
- Record a short video of it. Put the measurements and the choice (ship it, ship Big Buck Bunny instead, or drop it) under `## Waiting` for the maintainer.
