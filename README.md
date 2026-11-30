# best-survival-game-20261130-2200

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/Goresalink/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/Goresalink/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

Emberfall Vale — an original 2D top-down survival game, by bang ndien. You are Wren, a wanderer in a wild vale: chop wood, crack stone and pick berries by day, raise a campfire before dark, and hold the night against the gloomwolves. Health, hunger, stamina and warmth, a small inventory, cooking at the fire, spike fences, a torch, a bedroll to sleep the night away — and a dawn worth surviving for.

## Play it

```sh
python3 -m http.server -d game 8080
# then open http://localhost:8080 in desktop Chrome
```

- **WASD / arrows** move, **mouse** aims. **Click** to chop, mine, pick — or swing your hatchet.
- **Hold click** on a tree or rock to keep working it. **E** eats the best food you carry.
- **1–4** build: campfire, spike fence, torch, bedroll. **C** cooks at a campfire.
- **Shift** sprints (stamina). **P** pauses, **M** mutes.
- Survive the night: wolves fear firelight, fences bite back, and a bedroll lets you sleep until dawn — at the cost of hunger.

The game is plain static files under `game/` (no build step, no network requests, no libraries) with synthesized WebAudio sounds. `main.ts` copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json`.

## Run the entry program

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=mrxdrtaw&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
