<div align="center">
  <img src="logo.png" alt="Abyss Corridor" width="150" />

  # Abyss Corridor

  [中文](README.md) ｜ **English**

  **Pure front-end · zero build · no art assets —— a side-scrolling action Roguelike that runs straight in the browser**

  <img alt="version" src="badges/en/version.svg" />
  <img alt="engine" src="badges/en/engine.svg" />
  <img alt="build" src="badges/en/build.svg" />
  <img alt="pwa" src="badges/en/pwa.svg" />
  <img alt="platform" src="badges/en/platform.svg" />

  <sub>9 heroes · 13 enemy types · 27 relics · 15 environment effects · 13 endings</sub>

  <br /><br />

  <a href="https://effervescent-puppy-941d9f.netlify.app/"><b>▶ Play it now (online)</b></a>
</div>

---

## 📖 What is this

**Abyss Corridor** (深渊回廊) is a side-scrolling action Roguelike written by hand in **vanilla HTML / CSS / JavaScript + Phaser 3**.

You pick one of 9 heroes, take a starting boon, and descend into the corridor: room after room, cutting down monsters,
picking up relics and carrying curses. Every floor ends with a floor lord — and the corridor has no bottom. How deep you go is up to you.

There is no bundler, no `npm install` and no CDN. It does not even ship a single art asset:

- **Every character is drawn by code** — 9 heroes × 15 frames, 10 enemy types × 7 frames and 4 projectile skins, all rasterised frame by frame on offscreen canvases;
- **Every sound is synthesised by code** — BGM and SFX are generated live with WebAudio; there is no `.mp3` / `.wav` anywhere in the repo;
- **The engine is vendored** — `vendor/phaser.min.js`, so the game also runs offline.

The whole game is a pile of static files with no build step — but it **must be served over http** (see the launch options below).

---

## ✨ Highlights

| | |
|---|---|
| 🕹️ **Side-scrolling real-time combat** | Charged jumps, dive attacks, dodge rolls, perfect blocks, shield counters, chain attacks and fury bursts — every timing window is learnable |
| 🏗️ **Terrain skeletons (2.9 / 3.0)** | Every combat room rolls one: flat hall 30% / double deck 25% / broken bridge 17% / **tower 28%** (the room rotated 90°: one screen wide, one full floor plate every 220px, `Space` drops a floor); floor 1 stays flat, the tower joins the pool from floor 6 (18% through floor 15), and four consecutive misses force one |
| ⏳ **Three room mechanics (2.9)** | Collapsing corridor (locked exit + crystal keys + collapsing floor), hold the zone, and a clear-before-time-limit room — the first verbs besides "kill everything" |
| 🪜 **Jumping becomes combat language (2.9)** | One-way platforms, fast-fall through them, and head-stomp bounce; melee enemies can leap at airborne players |
| 🎭 **9 heroes, each with its own look and feel** | Two systems, melee and ranged; the Ranger, Mage and Sage fire their own projectiles (Gale Arrow / Arcane Orb / Psionic Wave) |
| 👹 **13 enemy types with distinct AI** | Chaser / charger / flyer / ranged kiter / shield / support / boss. The Mimic **copies your hero's body, gear and attack style** |
| 🧬 **Run-based Roguelike** | 27 relics in four schools + 10 curses + 15 environment effects, stacking risk and reward |
| 🗺️ **Branching room map** | Pick your route every floor: enemy / elite / mirror / treasure / shrine / shop / rest / random event / floor lord; combat rooms also stack terrain and mechanics |
| ♻️ **Two complete builds side by side** | One click in the sidebar switches between the current 2D build and 2.6 (the frozen legacy build); their saves are kept apart |
| 📱 **Playable on phones** | Virtual stick + touch buttons, automatic landscape and fullscreen, multi-touch, installable as a PWA |
| 💾 **5 save slots** | Import / export / rename / overwrite, autosave, and cross-version migration that only copies — never deletes |
| 📚 **In-game codex** | 11 categories built from the very data the game runs on — the codex cannot lie about the numbers |

---

## 🎮 How to play

### The loop

```
Start screen → pick a hero (9) → pick a starting boon → real-time 2D combat
   ↓
Floor N: entrance → branching rooms (choose your route) → … → floor lord room
   ↓                                                        ↓
clear rooms / grab relics / shop / endure curses ────  beat the floor lord → Abyss Rift choice → next floor
                                                           ↓
                                              "clear conditions" are checked once per floor — meet them and you may pick an ending
```

- There is no floor cap (custom difficulty can set one); dying ends the run;
- After every floor the sidebar's **clear conditions** are evaluated: **meet them and you can finish with an ending, or keep fighting.**

### Room types

| Room | Contents |
|---|---|
| Entrance | Start of the floor, a few enemies |
| Enemy | Regular enemies, more of them as you descend |
| Elite | Elite Guard / Necromancer plus adds, better rewards |
| Mirror | A Mimic that **copies your stats, body and attack style** |
| Treasure | No combat; gold + potions |
| Shrine | Pray for healing, or **sacrifice health to remove one curse** |
|商店| In-canvas shop: items, purification, relic-related goods |
| Rest | Heal up / tidy your build |
| Random event | One draw from the classic event pool (18+) |
| Floor lord | The floor boss (Floor Lord / Shadow King); beating it takes you deeper |

### Controls

**Keyboard / mouse**

| Key | Action |
|---|---|
| `A` `D` / `←` `→` | Move left / right |
| **Hold** `W` / `↑`, **release** to jump | Charged jump (how long you hold decides how high you go) |
| `J` / left mouse button | Attack (ranged heroes fire their own projectile) |
| `J` while airborne | Melee: **dive attack** (shockwave on landing) / Ranged: **air shot** (auto-locks the nearest enemy) |
| **Hold** `S` | Guard (shield up, reduced damage from the front; block on the rising edge = **perfect block**) |
| **Tap** `Space` / push the stick down | Standing on a thin platform → **drop through one layer** (one floor plate in the tower); hold it in the air to fast-fall. Always exactly one layer |
| `K` | Dodge (roll costs stamina, grants invincibility frames; dodge on the hit frame = **perfect dodge**) |
| `R` | Fury (burst once the gauge is full: 6 seconds of buffs, but you take more damage) |
| `E` | Hero skill (active skill, once per floor) |
| `L` | Drink a healing potion |
| Walk into the right-side portal | Open the room map and click a glowing neighbour to go deeper |

**Touch**

Left virtual stick (push up = charged jump), a big charged-jump button bottom right, attack bottom centre,
dodge top centre, guard / fury / skill on the right, potion top right.
The on-screen controls show and hide themselves based on your input method — use a mouse and the whole set disappears.

### Combat mechanics at a glance

<details>
<summary>Expand: the core timing windows and what they give you</summary>

| Mechanic | How | Reward |
|---|---|---|
| **Charged jump** | Hold jump to charge in place (the ring under you goes from blue to gold), release to leap | Tap ≈ 80px, full charge ≈ 380px — enough to reach every platform |
| **Dive attack** | Press attack while airborne to slam down fast | ×1.9 on the way down, then a 130px shockwave on landing |
| **Perfect dodge** | Dodge **on the exact frame you would be hit** (within 150ms of the roll) | Full stamina refund + nearby enemies frozen + 3s of "Sharpened" (×2.2 damage, always crits) |
| **Perfect block** | Raise the shield and block a frontal hit within 200ms | No damage at all + attacker knocked back + 3 shield + a 1.2s counter window |
| **Chain attacks** | Sweep / shield counter / lunge slash / landing slash (ranged heroes get four different ones) | Independent windows, with a "press J · XX" prompt above your head |
| **Fury** | Build it by hitting, killing, taking hits, and perfect dodges/blocks | 6 seconds of faster attacks, more damage and more speed — at the cost of +15% damage taken |
| **Stamina** | Dodging and guarding **share one pool** | "Roll or block" is a real decision; the bar glows when a perfect window is coming |
| **Corruption Pulse** | Curses and environments resolve on a beat that speeds up as you descend | Pressure rises over time; the HUD always shows the current beat |
| **Abyss Rift** | A three-way choice after each floor lord | Taste / Sink (take 2 curses for a relic + gold) / Refuse |
| **Tower: S / ↓ guards, Space drops** | The drop key moved from `↓` to `Space`: `S` and `↓` both guard (old habits keep working), `Space` drops one layer. Space used to be a second jump key and `W` / `↑` remain | Stand and press `Space` — no jump needed; holding it still drops exactly one layer (otherwise ten floor plates would be decoration) |
| **Tower: dropping is the dive** | Press `J` while dropping through a plate — clearance is 192px, so "slam on the way down" replaces "jump up and slam" | The same move, two sources: a flat hall dives from a jump, the tower dives from a fall |
| **Tower: enemies follow you down** | Melee enemies more than 120px above you drop one plate every 1.2s; arrows pierce one plate; flyers ignore plates but still respect the walls | Skipped floors never stay empty — everyone meets at the bottom and the door lock is still "clear them all" |
| **Tower: traps** | 60% of floors carry one (20% of those carry two; the bottom floor never does): spike (below you, visual + sound) / falling rock (**sound only**) / collapsing plate (drops you a floor, no damage) / crushing jaws (100% + stun) / wall arrow (jump to dodge) | Five traps, five different dodges — one action can never answer them all. Invincibility frames never take trap damage |

</details>

### The 9 heroes

| Hero | Role | Active skill (once per floor) |
|---|---|---|
| Warrior | High health, tanks head-on | War Cry: +6 shield and knocks nearby enemies back |
| Guardian | As tough as it gets | Bulwark: +6 shield, half damage taken for 4s |
| Paladin | Offence and defence | Divine Judgment: +8 shield and heals |
| Rogue | Burst damage | Shadow Dance: ×2 attack for 3s |
| Ranger | Ranged DPS | Precise Shot: fires a piercing arrow |
| Mage | Ranged AoE | Elemental Storm: 210px burst centred on you |
| Sage | Ranged support | Mana Infusion: heal + shield + attack buff |
| Berserker | Stronger as he bleeds | Last Stand: lose 15% current health for 8s of ×2.5 attack and lifesteal |
| Shadow | High risk, high reward | Shadow Strike: 1.2s invincibility + ×3 attack for 3s |

Every hero also has a **passive** (shield at the start of a fight, bonus damage on the first hit, heal on the first kill,
shield on a successful dodge …) plus a full set of bespoke animations and weapon silhouettes —
see [`其他/角色形象设定.md`](其他/角色形象设定.md) (Chinese).

---

## 🚀 Quick start

### Option 1: play online

Already deployed on Netlify — click and play, no download, no sign-up:

```
https://shenyuanhuilang.netlify.app/
```

### Option 2: a local server (recommended)

The game uses a PWA manifest, the fullscreen API, orientation lock and `fetch`, all of which browsers restrict under `file://`,
so **opening it through a local server is recommended**:

```bash
# A: the debug server that ships with the project (port 8123, caching disabled)
python 其他/本地服务器.py
# then open http://127.0.0.1:8123/

# B: any static server
python -m http.server 8123
npx serve .
```

> 💡 `其他/本地服务器.py` adds `Cache-Control: no-store` to every response.
> That matters a lot when debugging on a phone: a plain `http.server` sends no cache headers, browsers then
> heuristically cache the **HTML**, and you end up chasing "I changed the code but my phone still shows the old build".

### Why there is no "just double-click it" option

Since 3.1.2 the in-game changelog panel `fetch`-es `其他/更新日志.md` (a single source of truth),
and `file://` blocks `fetch`, the PWA manifest, the fullscreen API and orientation lock.
So local play **requires a server** — see Option 2. Double-clicking would leave two features broken,
which is worse than having exactly one correct path
(PWA and automatic landscape will not work that way).

### Playing on a phone

1. Open one of the addresses above in your phone browser (same LAN as your PC — use the PC's local IP);
2. **iPhone / iPad**: Safari has no element-fullscreen API, so automatic landscape is impossible — for a real fullscreen experience tap "Share → Add to Home Screen" and launch from the home screen icon;
3. **Android**: entering 2D combat requests fullscreen + landscape lock automatically; if a system dialog knocks it out, one tap on the screen restores it.

### Deploying it yourself

The whole game is static files, so any static host will do (the author currently uses Netlify):
point the host at the repo, leave the build command empty and set the publish directory to the repo root.

GitHub Pages works just as well: `Settings → Pages → Source: Deploy from a branch`, pick the `main` branch and `/ (root)`;
once enabled the address is `https://sjgfusv.github.io/shenyuanhuilang/`.

Neither option needs any extra configuration — `index.html` in the root already handles the redirect.

---

## 🗂️ Project structure

```
深渊回廊/
├── README.md                # Chinese README (the main one)
├── README.en.md             # This file — the two link to each other at the top
├── index.html              # Entry point: redirects to 主界面.html
├── 主界面.html              # The single page shell (start screen / sidebar / every modal / the 2D stage container)
├── 主样式.css               # All styles
├── 主程序.js                # Core: heroes / rooms / economy / difficulty / endings / codex / saves / cheats / dev commands
├── 经典2D.js                # Host: turns the core's room list into 2D rooms and writes real-time results back
├── 战斗2D.js                # Presentation: the real-time action engine (physics / enemy AI / HUD / in-canvas panels)
├── 角色形象.js              # Procedural sprite generation for 9 heroes + 10 enemy types
├── AbyssAudio.js            # Procedural audio engine (BGM + SFX, all synthesised live)
├── 试炼程序.js               # Legacy: the 2.6 trial-mode layer (shut down in the new build, no longer loaded)
├── manifest.webmanifest     # PWA manifest
├── jsconfig.json            # Editor type hints (not used at runtime)
├── favicon.ico / logo.png   # Icons
├── LICENSE                  # MIT license
├── badges/                  # Local badge SVGs for both READMEs (Chinese at the root, English under badges/en/)
├── vendor/
│   └── phaser.min.js        # Phaser 3.80.1 (vendored, no network needed)
├── 老版3.1.2/                # The frozen 3.1.2 build (modular 2D version, switchable from the sidebar)
├── 测试/                     # Browser test panel and regression scripts
├── 其他/                     # Debug server, design docs, preview pages, historical changelog, delivered plans and feedback records
└── 待做/                     # Placeholders for upcoming work (monsters / random events / styles)
```

> All file names are in Chinese because the game itself is Chinese; the source is UTF-8 throughout.

### Layering

```
Core        主程序.js    Game rules: floors / economy / difficulty / endings / saves / codex (not a line of 2D code)
  ↑ narrow interface window.经典2D内核
Host        经典2D.js    Room mapping / stat mapping / event write-back / panel contents
  ↑ bridge API + events
Presentation 战斗2D.js  Pure real-time combat front end (rendering / physics / AI / HUD, no game rules)
Assets      角色形象.js / AbyssAudio.js / 主样式.css
```

Engine and host talk through a **pluggable contract**: `startRun` goes in, events and `bridge` come out,
which is why the same combat engine still serves the legacy 2.6 build as well.

---

## 🏗️ Tech stack and implementation

- **Stack**: vanilla HTML / CSS / JavaScript (ES2024, no framework, no TypeScript, no bundler) + Phaser 3.80.1
- **Dependencies**: none — no `npm`, no `node_modules`; clone it and it runs
- **Size**: roughly 33,000 lines of hand-written code (`主程序.js` 12k / `战斗2D.js` 10k / `经典2D.js` 2.4k / `主样式.css` 5.6k …)
- **Saves**: `localStorage`, 5 slots + import/export; 2.7 uses its own namespace so the two builds never collide
- **Assets**: **zero external files**. Sprites are drawn frame by frame on offscreen canvases and cached by key; audio is synthesised live with WebAudio

### Details worth a look

<details>
<summary><b>Character art: one part library, 19 characters</b></summary>

Five part families (`head / weapon / offhand / legs / extras`) plus body parameters share one codebase yet look nothing alike:
silhouette first (at 64px tall and moving fast, the outline is the only thing you can read instantly), colour as identity
(purple=arcane / green=ranger / gold=elite / blood red=floor lord …).
Health bar widths are derived from the **measured ink extents** of every frame, so an enemy bar never looks wider than its owner.

</details>

<details>
<summary><b>Audio: BGM and SFX with no audio files</b></summary>

`AbyssAudio.js` synthesises everything from oscillators, noise and filters, with scenes for menu / explore / battle / elite /
mirror / boss / shop / rest / choice / ending. If the audio engine is missing, locked or muted by the user, every call is
silently skipped — audio can never break combat.

</details>

<details>
<summary><b>Fallback chain: it never just goes blank</b></summary>

`WebGL → Canvas → explanatory panel`. If the WebGL probe fails it retries with Canvas at low quality; if both renderers fail
a panel explains why and offers three ways out: retry 2D, switch to the legacy 2.6 build, or continue in text mode.

</details>

<details>
<summary><b>Frame-level performance: object pools and texture caching</b></summary>

Pooled floating text, rotating particle emitters, batched floors and platforms via TileSprite, health bar textures cached
1:1 by size, starfield updates throttled to every third frame, map nodes destroyed together with their tweens on close.
A stress scene with 7 enemies attacking continuously costs about 1.16ms per frame, and the number of display objects
and textures stays flat over long fights.

</details>

<details>
<summary><b>Mobile: landscape, fullscreen and visualViewport</b></summary>

`orientation.lock('landscape')` must be called inside a user gesture, so the fullscreen request hangs off the "Start game"
button; if a system dialog knocks it out, touch events re-lock it. The container height is written into a CSS variable from
`visualViewport.height` so bottom buttons are not pushed under the address bar. iOS Safari has no element fullscreen —
there the official route is "Add to Home Screen".

</details>

---

## 📚 Development docs

`其他/` and `待做/` keep the full development trail. If you want to dig into the implementation, read them in this order
(the documents are in Chinese):

| Document | Contents |
|---|---|
| [`其他/2D实时战斗实现说明.md`](其他/2D实时战斗实现说明.md) | Combat design, architecture, public API, AI state machine, design system and per-item measurements |
| [`其他/角色形象设定.md`](其他/角色形象设定.md) | Silhouette design and procedural drawing conventions for all 19 characters |
| [`其他/2.7规划.md`](其他/2.7规划.md) | The complete 2.7 plan ("merge trials into classic") with per-phase delivery records |
| [`其他/2.7合并遗留修复清单.md`](其他/2.7合并遗留修复清单.md) | Post-merge issues and the evidence gathered while fixing them |
| [`其他/2.9.1反馈与改进.md`](其他/2.9.1反馈与改进.md) | The feedback plan and per-batch records from 2.9.1 onwards (core-defence hold room, bridge rework, preview criteria) |
| `其他/*预览.html` | Standalone preview pages (character art / trial styles / relic icons / badges / sprites) running the same code as the game; 2.9 adds the collapsing-corridor tuning page |
| `测试/*.js` | Regression scripts for items, relics, environments, monsters, saves, mobile layout and more |

---

## 🗺️ Versions and roadmap

- **v3.1.1** Full art rebuild — every character and every backdrop redrawn at the pixel level: **① Characters move from vector to pixels** — the old sprites were stacks of Graphics primitives scaled up with anti-aliasing, which read as soft blobs; each frame is now painted on a 64×64 RGBA buffer with integer-pixel polygons, ellipses and tapered tubes, then finished with two uniform passes (a top/left rim light plus a bottom/right shade, and an outline whose colour follows the neighbouring pixel — cool for metal, warm for leather), uploaded once as a canvas texture that the preview page and the game share pixel for pixel. **② Skeletons** — actions are translated into joint coordinates (hip, knee, ankle, shoulder, elbow, hand, head) and drawn from one pose table for all 21 × 22 frames; proportions are now head 12 / torso 16–18 / legs 20 with the feet drawn at y=62 (the old build stopped at 60, i.e. 4 px above the ground). **③ All 22 characters rebuilt** — five torso shapes × 18 head pieces × 13 weapons; the skeleton got a real bone torso (shoulder girdle, spine, three ribs, pelvis), the dark claw became a quadruped and the weaver an eight-legged spider; death frames differ per rig (a body on its side, a flattened beast, curled spider legs) and each keeps its own headgear. **④ Backdrops redrawn** — textures go from 480×270 to 1024×576 (upscale drops from 3× to 1.4×) and are painted as material first: offset ashlar blocks with chisel marks, arches with voussoirs and a dark reveal, torches with halos and floor reflections, cold volumetric light, dust and a faint grain/vignette — three distinct families (arcade hall, great hall, quiet chamber) plus the brick shaft. **⑤ Second pass (same version)** — the author saw the characters as *too skinny in game*, so all 22 were widened by ~30% horizontally (height and foot baseline untouched) and their textures switched to **NEAREST** sampling (linear filtering was half of the in-game softness). Backdrops that looked soft got a viewport-driven texture budget (1024/1280/1600/1920 picked from the display size the placement formula actually needs) with the 1024×576 design space re-rasterised via `ctx.scale`, cutting the real in-game upscale at a 1384-wide viewport from 1.27× to 1.01×. The tower shaft was redrawn (side walls with iron ladders and bands, a cage lantern, warm floor light against cold daylight from above). The four ranged projectiles became pixel art, and the 26 terrain pieces, 5 combat VFX and 5 status bars were redrawn — all at their original sizes. **⑥ Verified** — 246 assertions in the 3.1 harness, 613 in the serial regression, 148 in the tower shell and 67 in the corridor bench, all green.
- **v3.1** drag-to-look camera · live minimap · redrawn characters with more frames · a background per room: **① Drag-to-look** — press and drag on empty space to pan the camera 1:1 with the pointer; on release it eases back to following the hero within 260 ms, recomputed from the hero’s **current** position. While dragging **every action keeps working** (move / attack / dodge / skill / potion / guard / fury, enemy AI, corruption pulse and mechanic timers all keep running) — drag only hands the camera’s control to the pointer, it never pauses the game. Only the room bounds clamp it (no artificial offset limit), so the hero may run off-screen; once clamped, the drag baseline is corrected so reversing direction responds immediately. Both camera paths (hall follow and tower manual interpolation) are supported. **Behaviour change**: the two “tap empty space to swing” shortcuts are gone (desktop uses `J`, touch uses the Attack button) so the pointer is free — `TOGGLES.dragView = "off"` restores 3.0.2 input exactly. **② Live minimap** — while dragging, a real-time room map fades in at the top right: ground segments (with broken-bridge gaps and offsets), platforms, tower decks and walls, enemies coloured by tier, uncollected crystals in three colours, the room objective, the hold-the-core objective with its HP arc, the portal’s open/closed state, the hero’s facing and a viewport rectangle. **Traps are never drawn.** The world rectangle is the camera bounds, so “where you can drag” equals “what is drawn”; terrain is drawn once per room and the rest every 100 ms, fading out 900 ms after release. A “Room minimap” setting (on by default) and a custom-layout unit (move / scale / opacity / hide, where scaling never changes the world→map ratio) are included. **③ Characters redrawn + more frames** (this vector build was replaced by the pixel version in v3.1.1) — **all 22 characters were redrawn**: five torso shapes (plate / lean / robe / hulk / beast — narrow body, wide shoulders, cinched waist, three-piece tasset), legs rebuilt as thigh→knee→shin→boot, all 19 head pieces rewritten (neck, negative-space visor, cheek guards, layered crowns/antlers/feathers), every weapon redrawn, 22 recolourings with a rim light, and the head-to-body ratio moved from 1:1.4 to 1:3; heroes 15 → 21 frames, monsters 7 → 14, with frame rates recalibrated so total durations stay the same (run 18 fps, attack 20 fps: still 333 ms and 200 ms per cycle). Frame counts used to live in three places (the character module’s frame switch, the engine’s frame arrays, the preview page’s hard-coded labels); they are now one action table that exports totals, ranges, frame rates and preview labels, and pose functions only understand (action, phase) — adding a frame means editing one place. **④ A background per room** — ten room types each get a 480×270 code-drawn backdrop plus a dedicated tower-shaft one; mechanic overlays (collapse / hold / timed) are baked into the same texture, so each room stays at “1 backdrop + ≤2 world-space silhouettes”. The backdrop is screen-space horizontally but **locked to the world ground line vertically** (the horizon is drawn at the bottom of the texture and the sprite is placed so its bottom edge sits on groundY, so pillars never float), silhouettes parallax at 0.22 / 0.34, all of it below the ground strip, and the tower gets no silhouettes. **⑤ Redrawn assets** — ground tile (still a 64×64 canvas), slash arc, portal, and a **separately split hit spark** (the original spark used by rising embers and webs is pixel-for-pixel untouched). The asset preview page now groups character frames by action, adds a “Room backgrounds” section, and the 3.1 harness compares the preview page and the game **pixel by pixel**; new `测试/3.1验证台.html` (244 assertions) joined the serial regression, which went from 367 to 611 assertions, all green
- **v3.0.3** the cheat panel and the dev console: they opened, typed and ran, but **half of it was “fake success” in 2D** — the three controls in the panel’s real-time block had no listeners at all (a fresh run goes through `bindAllEvents`, while the binding sat in a path only save-loading ever takes), and stat edits / `heal` / `god` only wrote the kernel, so the canvas health bar and attack number never moved. All of it now reaches the engine: edits are pushed immediately, `heal` really tops you up (3 → max), `god` toggles the engine’s own invincibility (no more writing 9999 into the kernel and polluting the next run), `add` and `relic` are one implementation (the panel’s relic dropdown now lists the 27-relic 2D pool instead of the old 17), `rollback` pushes the whole state back, and jumping layers (`floor` / `tp` / the panel’s floor field) now **actually** switches floors and rebuilds the room (the engine gained a floor-jump entry point and lands you in room 0). Also cleared a batch of fake successes: `spawn` / `kill` / `battle` / `event` / `speed` now say plainly that they are turn-based only (the toolbar’s instant-kill button is gone), `help` / `ending` output is no longer swallowed by the log filter, and `Ctrl+Shift+D` can switch dev mode back on after switching it off (the listener is installed once and never removed). Plus: fixed the “Apply / Clear curses” buttons overflowing the panel and added a “friction guard only” note to the password gate. Harnesses: 367 / 67 / 148 all green
- **v3.0.2** fog that reads as fog · a scrolling number feed · towers that show up more and no longer let you camp a floor above: **① Fog** — it used to be a hard-edged `add.rectangle` colour block (a ruler-straight top edge, worst on Hell), now an 8×256 vertical gradient plus three slowly drifting soft blobs whose top edge fades out by itself. The anchor was wrong too: in towers the fog now sits at the **bottom of the shaft**, not at the screen edge, so you only see it when the camera gets close to the bottom and the middle of the screen stays clean (3.0.1’s `scrollFactorY = 0` merely traded the red block for a band smeared over every depth). **② A scrolling number feed** — top right under the corruption pulse, four lines, newest at the bottom, 2.5s per entry, the fifth pushes the oldest out, desktop and tablets only (phones keep the centre banner); **every gain** feeds it: kill gold, chests, all three crystals, shrines, healing, shields, room-clear gold and XP, rewards, events, shops, relics. **③ Towers** — the dive multiplier now grows with fall distance (×2.1 through one floor, ×2.3 through two, still ×1.9 in horizontal rooms); spawn weight 8% → 18% (floors 6–15) and 15% → 28% (16+), with a pity rule that forces one after four misses; this also fixes "raising the tower weight eats the mechanic rooms" (mechanics are now rolled first — the 100-room sample went from 0 hold rooms back to the design rate); anti-air leaps reach 238px in towers (one floor is 220), and 30% of the per-floor spawns are ranged or throwing units, so a floor above is no longer a safe zone. Also fixed `测试/房间节奏测试.js`, the four flaky tower-harness assertions (113 → 133) and six new feed assertions in the bridge harness (61 → 67)
- **v3.0.1** the tower fog stops hovering mid-screen · the drop key moves to Space: the fog layer used `scrollFactorY = 1`, which keeps it glued to the bottom edge in horizontal rooms but lets the tower camera scroll it into the middle of the screen (hell’s fog is a dark red, so it looked like the horizon block from a horizontal room leaking through). It is now pinned to the bottom edge in towers and keeps its 0.2 parallax elsewhere. The drop key moved from `↓` to `Space` (`Space` no longer jumps — `W` / `↑` remain — and `↓` guards again); touch controls unchanged. HUD hint, two codex entries and the tower harness (112 → 113) updated
- **v3.0** rotate the room 90° · wire the numbers back into the engine: two themes. **① Migration debt** — the whole layer of "the kernel changed a number, the engine never heard about it" from the text-UI to 2D move: combat rewards and random events now push stats and relics (6 of the 20 events were completely inert or a net loss), shields sync both ways (burning your shield and then taking a relic no longer refills it), XP becomes a second currency, the strength potion is implemented (drunk automatically on entering a combat room, ×1.25 damage for that room), double gold and life shield finally work, relic logs use the engine's display names, and **you can see what you took** (reward cards preview "attack 5 → 6", a 1.2s change banner, HUD digits bounce and roll). **② The tower** — real vertical rooms: one screen wide, a full floor plate every 220px, real walls on both sides, a vertically scrolling camera, `S` guards and `↓` drops exactly one layer, enemies that follow you down, projectiles that pierce one plate, five traps with learnable tells and no unsolvable pairs, and floor-number notches instead of a HUD counter
- **v2.9.4** read the room first, then walk out yourself: hold rooms now **start only when you enter the shield** — before that the core is invulnerable, the timer is stopped and no waves spawn. Wave sizes follow a floor curve (5 per wave on floor 3 up to 15 on floor 15, then capped), cutting Hell floor 4 from 15 per wave / 10 on screen to 9 / 7. Timed rooms gain a screen-anchored countdown with three colour bands, a per-second tick in the last five seconds, and a three-state entrance candle. **Hold rooms** settle their reward as soon as the core is held and open the map right after you choose, with the portal kept lit as a fallback; every other room type still requires walking through the portal to settle. This also fixes repeated rewards when reopening the map
- **v2.9.3** hold the core · a bridge that reads as broken: the hold room is now **protect a core** — the horde targets the core first, and surviving the 16s assault pays out by remaining core HP (perfect ×1.5 + crystal / held / narrow win / shattered: no reward but the door still opens); standing in the ring is now a shield (half damage to the core) and going idle for 3s costs 1% max HP. The broken bridge gains jagged cross-sections with rebar and a snapped beam, abyss fade with rising fog, pier seams and landing cracks, per-segment height offsets, gap widths that scale by floor (128 / 192 / two gaps), plus three additions: a far-bank sniper, falling rocks, and a plank that gives way. The preview page now judges runs by segments left at the exit (the primary metric) plus an over-collect rate, dropping the always-zero trapped rate
- **v2.9.2** readable · visible · nothing wasted: pass-through platforms became **thin, cold light sheets with a dissolving underside**, while solid decks became **thick warm brick with pillars and end walls** — you can tell what you can pass through by looking at the bottom edge (this also fixes the deck art sitting 22px above the collision surface). Fixes three bugs: the shade flying off-screen and stalling the room, mimics not copying ranged attacks, and the light-boots stamina cap never applying. New mechanics are now taught on floors 3/4/5, every floor from 3 onwards guarantees one mechanic room, and the broken bridge arrives on floor 3. Four relics now swap a whole set with your weapon (Tracking Charm ↔ Seamfinder, Piercing Arrow ↔ Rankbreaker, Heavy Strike ↔ Starfall, Chain Master ↔ Chainbolt). Once all relics are collected the reward converts into gold and healing instead of cursing you for nothing
- **v2.9.1** mechanic rooms get their finishing pass: a collapse room is no longer flat-only — it also runs on the **double deck** (the upper deck collapses as one block after ~17s; you are shaken down without damage) and on the **broken bridge** (the natural gap counts as a block that has already fallen; the remaining 6 blocks keep collapsing). Both new layouts guarantee you cannot gather the required crystals on one layer or one side alone. Also fixes collapse/hold rooms paying no gold, XP or reward choice; adds the four collapse bonuses (base / speed / collect / no-fall); the hold circle no longer sits under the HUD; the every-5-floors guarantee is now per floor; four independent rollback switches were added
- **v2.9** rooms are no longer all the same: three terrain skeletons (flat hall / double deck / broken bridge) plus three room mechanics (collapsing corridor / hold the zone / time limit); crystals were reduced, tri-coloured and given a hold-to-channel pickup; one-way platforms, fast-fall and head-stomp bounce; enemies gained late-windup armour and anti-air leaps. Mechanic numbers scale with difficulty, with normal fixed at the tested 8 segments / 4.0s / 3 crystals — see the in-game changelog
- **v2.8.3** attribute entry and codex polish
- **v2.7.2** feel and display fixes — see the in-game changelog
- **v2.7** two builds and a fully 2D game: classic mode became real-time 2D, trials were merged in and shut down, 2.6 was frozen
- **v2.6** 2D trials: turn-based combat rebuilt as a side-scrolling action game
- **v0.1 → v2.5** from a text roguelike upwards: hero skills, relics, endings, codex, saves, cheat panel, custom difficulty, random events…

Next steps and known trade-offs live in [`待做/`](待做) — more monsters and random events. Delivered plans and feedback records are archived under [`其他/`](其他).

---

## ❓ FAQ

<details>
<summary><b>Why does opening the file directly behave oddly on a phone?</b></summary>

Under `file://` the PWA, fullscreen, orientation lock and some network requests are all restricted by the browser.
Use one of the local-server options from "Quick start" instead.

</details>

<details>
<summary><b>Why does the game not switch to landscape on iPhone?</b></summary>

iOS Safari does not provide an element-fullscreen API, and `screen.orientation.lock()` requires fullscreen first —
so that route is closed on iPhone / iPad from the start. The only official way to get a real fullscreen is
"Share → Add to Home Screen"; launched that way it runs in its own window with no address bar.

</details>

<details>
<summary><b>Where are my saves? Can I lose them?</b></summary>

In your browser's `localStorage` (2.7 uses `abyss27_*` keys, the legacy build keeps `abyss_*`, so they never interfere).
Clearing browser data clears the saves with it — export anything you care about via "Save management → Export".

</details>

<details>
<summary><b>What is the legacy "2.6" build?</b></summary>

3.1.2 is the last complete 2D release before the 3D conversion, kept as a frozen snapshot in `老版3.1.2/` (save data isolated from the main build)
and reachable from the sidebar at any time. The two builds keep separate progress.

</details>

<details>
<summary><b>The game is hard — is there any way to cheat?</b></summary>

Yes. A cheat panel is built into the game (open it from the sidebar) and there is a developer mode
(add `?dev=true` to the URL for console commands to skip floors, grant relics, add curses and so on).
`测试/测试面板.html` and the regression scripts exist for verifying values and flows.

</details>

---

## 👤 Author

**heshen** — all 20000+ lines written by one person.

From the v0.1 text roguelike to the 2.7 side-scrolling action game, through turn-based combat, 2D trials,
two coexisting builds and their eventual merge. The changelog and every round of feedback in `待做/` are still in the repo.

> That "— 咕咕嘎嘎 —" on the start screen is an easter egg. Do not ask.

## 📄 License

Released under the [MIT License](LICENSE) — use it, modify it and redistribute it freely, just keep the copyright notice.

Character sprites, sound and logo are all generated by the code in this repository; no third-party assets are involved,
so go ahead and change whatever you like.

## ⭐ About

If this project looks like fun, a star is appreciated — or open an issue and tell me how deep into the corridor you got.

(This document was written by AI)
