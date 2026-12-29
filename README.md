# curling-game

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/szg1214592551-hash/curling-game/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/szg1214592551-hash/curling-game/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Button & Brush** — a top-down curling duel against the CPU, played offline in a desktop browser. You are RED, the CPU is AMBER: four stones each per end, four ends, hammer throws last. Aim with the mouse, hold to set the weight (guard / draw / takeout zones on the meter), pick the curl with A/D, release to deliver, then hold again to sweep the stone home — sweeping polishes a visible brush trail, carries the stone farther and straightens its line. Stones curl harder as they slow, collide with real momentum, and can be knocked clean out of the house; hog-line and out-of-bounds rules apply, blank ends keep the hammer, and a tied match goes to an extra end. The CPU skip plans draws, guards, freezes and takeouts by simulating each candidate shot on the same physics the preview shows you. Rookie and Pro difficulties, synthesized WebAudio sound (ice rumble, granite clacks, brush swishes, crowd), no assets and no network requests.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 — or simply open game/index.html in a browser
```

To rebuild the entry dossier the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=qhghm4tm&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
