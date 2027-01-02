# Changelog

Every push to `yr-gitpro/open-water-rage` is logged here with **what** changed and **why**.

---

## 2027-01-02 — Eliminate frame lags, sand GC stutters & redundant ocean shader work
- **Branch:** `perf/smooth-fps-zero-stutter` (auto-merged to `main`)
- **What changed:**
  - `src/shaders/ocean.js`:
    - Passed `vSI` (`shoreInfo`) from the vertex shader and only re-evaluated exact `shoreInfo()` in the fragment shader within `32 m` of shore — skipping ~5.5M `atan()` and ~11M `sin()` calls per frame across open ocean.
    - Guarded all 3 Voronoi foam loops (`vor()`, 27 `sin()` calls/pixel) inside `if (dist < 240. && (mk > 0.01 || sheetBehind > 0.01))` and reduced distant octaves so clean open-ocean pixels pay **zero** Voronoi cost.
    - Used single hardware-bilinear reflection fetch on `detail <= 3`, tightened distant wave normal fade cutoff (`0.08 → 0.14`).
  - `src/game/openWater.js`:
    - **Killed open-ocean sand stutter:** Added a `< 38 m` shoreline early-out in `sandCentre()` and `sandRefresh()`, and replaced per-shift `new Float32Array(NN)` + `new T.Color()` + nested `[y,r,g,b]` array allocations with pre-allocated reusable buffers (`_oldD`, `_oldF`, `_sandL`, `_sandCol`). Previously moving `9.5 m` across open water triggered GC + a 26k-vertex CPU rebuild + 4 full GPU buffer re-uploads!
    - **Balanced `QPRES` presets** (lighter water meshes `88–168`, `rays: false` removing the 16-tap god-rays pass as requested, smarter reflection cadence `reflStride 3–4`).
    - Fixed `targets()` to reuse `_bufSz` cleanly, throttled `stream()` (`0.4 s`), `near` island sorting (`0.25 s` or `12 m` moved), `drawRadar()` (`20 Hz`), flag CPU normal rebuilds (every 2nd frame & skipped when `ow01Hull` is hidden), capped `physAcc` to `0.05 s` (no spiral-of-death), and slowed Auto-Cycle PMREM rebuilds (`1.8 s → 6.5 s`).
  - `src/engine/drs.js`: Lowered DRS floor (`0.75 → 0.62` with RCAS sharpening keeping edges crisp), raised resize cooldown (`1.8 → 2.6 s`) to prevent render-target thrashing, and required dead-flat jitter (`emaVar < 1.6 ms`) before locking to `30 Hz` vsync mode.
- **Why:** Players reported periodic lags and hitches during gameplay; profiling uncovered open-ocean `sandCentre()` GC/vertex rebuilds every `9.5 m`, unconditional `vor()` + `shoreInfo()` loops per ocean pixel, heavy 16-tap god rays, and `1.8 s` PMREM stalls.

## 2026-12-31 — Photorealistic boat-to-water interaction: bow spray wings, wake, wet hull & droplets (PR #33)
- **Branch:** `feat/realistic-boat-water-interaction` (auto-merged to `main`)
- **What changed:**
  - `src/shaders/ocean.js`:
    - Moved `boatInv`, `bspeed`, `boostF`, and `uHullDim` into shared `WAVE` uniforms so the **vertex shader** physically displaces a flared **bow shoulder wave crest** (`+0.18..0.48 m` swelling upward and tilting normals to catch sunlight) and a subtle **stern squat trough** behind the transom at speed (`bspeed > 1.2`).
    - Added **always-on idle waterline lapping foam & contact AO meniscus** hugging hull sides, bow, and swim platform even at `0 KM/H`.
    - Upgraded **stern prop-wash** into turbulent twin-stream boiling white foam over **glowing emerald-turquoise aerated water** with lacy Voronoi breakup (`lace`, `bub`, `nHi`) so it stays textured instead of solid white.
    - Upgraded the existing `wk[32]` Kelvin V-wake loop with **divergent double chevron crests**, wider aerated inner wash carpet, and stronger wave-wake specular normals (`0.34 → 0.58`) — zero extra uniforms or CPU loops.
  - `src/game/openWater.js`:
    - Added **`attachHullWetness()`** `onBeforeCompile` shader on `white`, `navy`, `red`, and `accentPaint` (cleared on remote peer clones) so the lower hull dynamically darkens (`-26%`), turns mirror-wet (`roughness 0.07`), and shimmers with wavy aqua caustics as waves roll up/down and splash height climbs with speed.
    - Added **3D translucent bow spray wing sheets** (`bowSprayGroup`, `280` tris total) with custom procedural scrolling mist GLSL shader curling symmetrically off both flared bow chines and scaling per vessel (`ow01` through `yacht`).
    - Enhanced `splashCurtain()` and `step(dt)` to emit **backlit glassy `waterDrop()` droplets** + lacy foam beads at speed, on wave slams, and subtly around the bow & swim platform when idling. Tightened `dropMat` max lens point size (`26 → 10.5 px`) so close droplets stay crisp and sparkling instead of oversized bokeh circles.
    - Scaled wake trail emission offset dynamically (`curBoat.wakeOff * 0.72`).
- **Why:** Player reference photos highlighted five missing realism layers: curling translucent bow spray wings, idle swim-platform lapping foam, turbulent aerated twin-prop Kelvin wakes, wet glossy hull waterline caustics, and sharp sparkling droplet bursts.

## 2026-12-31 — Fix curved boat decks, hull windows, flybridge Z-fighting & crew seating heights (PR #32)
- **Branch:** `fix/boat-geometry-and-seating` (auto-merged to `main`)
- **What changed:**
  - `src/engine/boats.js`:
    - Added **`deckSlab()`** (extruded decks matching the exact `wd(u)` hull curve) and **`hullBand()`** (curved side ribbons hugging lofted hull topsides) so no straight boxes poke out of tapered bows or float off hull walls.
    - **Vermeer 42 Flybridge (`yacht`):** Rebuilt main teak deck as a curved `deckSlab`, replaced protruding straight hull window/glow/strake boxes with curved `hullBand` ribbons, seated foredeck loungers cleanly onto the curved bow cap with matching upward slope (`-0.055 rad`), rebuilt salon glass as flush recessed panels with mullions on a clean pearl-white gelcoat superstructure (eliminating vertical striping on pillars), raised the flybridge teak deck above the roof slab (`2.47 → 2.50`) to eliminate Z-fighting, anchored bow pulpit stanchions & hardtop pillars directly to the deck, and fixed flybridge crew/chair/wheel/throttle heights (`y: 2.12 → 2.51`) so legs rest cleanly on the teak floor.
    - **Solis X-Cat 880 (`catamaran`):** Built wing-bridge & teak inlay via `deckSlab`, replaced straight sponson strips with curved ribbons, and raised chairs/crew/wheel/throttle/canopy/arch onto the teak deck top (`y: 0.24 → 0.82`) so chairs are no longer buried in the deck.
    - **Valkyrie 720 RIB (`rib`):** Built curved teak deck via `deckSlab` tucked inside the inflatable pontoons, added cylindrical rescue collar bands wrapping the mid-pontoons, raised pontoon grab-line ropes clear of the tube wall, and shifted helm seats/crew back `8 cm` for clean toe clearance behind the console.
    - **Corsair V12 Offshore (`cigarette`):** Replaced straight side stripe with a curved `hullBand` ribbon, built contoured aft cockpit teak deck, and matched the twin V12 air-scoop pitch (`-0.016 rad`) to the rising foredeck slope.
    - **Apex PWC-300 (`jetski`):** Built curved footwell floor & accent stripe, tucked nose cowl forward for rider legroom, lowered/repositioned the tandem saddle bolster, and raised rider/passenger/handlebar heights so neither rider clips into the saddle or cowl.
- **Why:** Close-up player screenshots exposed overhanging rectangular decks, floating hull window boxes, flybridge Z-fighting, and sunken crew legs on the new vessels; this rebuild aligns every deck, trim strip, window, railing, and seat mathematically to each hull.

## 2026-12-31 — Purchasable boat fleet with distinct hydrodynamic physics & 12 hull skins (PR #31)
- **Branch:** `feat/boats-and-skins` (auto-merged to `main`)
- **What changed:**
  - `src/engine/boats.js` (new):
    - **6 playable vessels (`BOAT_DEFS`)** with distinct 3D hulls, seating/crew offsets, wake widths, engine pitch multipliers, camera framing, hull cutouts, and full real-life environmental physics:
      1. **`OW·01 Sport Cruiser`** (`$0`, default — original hull geometry & crew GLBs preserved untouched)
      2. **`Apex PWC-300`** (`$650`, jet ski — featherlight mass, razor carving & deep inward bank, big jumps, shallow `0.18 m` draft for easy beaching, tandem saddle, higher-pitched jet engine)
      3. **`Valkyrie 720 RIB`** (`$1,400`, rescue RIB — inflatable Hypalon pontoons w/ sealed stern end-cones, A-frame amber strobe, rock-solid rough-wave/tsunami stability, high lateral grip & `1.55×` hull armor)
      4. **`Solis X-Cat 880`** (`$2,800`, speed catamaran — twin air-tunnel sponsons, dead-flat cornering, low drag for top speed & hydro-boost, huge wide twin wake, minimal wind heel)
      5. **`Corsair V12 Offshore`** (`$4,500`, offshore powerboat — needle-nose hull, twin air scoops, triple V12 outboards, fastest top speed, long pitch inertia cutting chop, wide turning arcs, delicate `0.72×` racing hull)
      6. **`Vermeer 42 Flybridge`** (`$7,500`, luxury yacht — heavyweight two-deck flybridge cruiser w/ salon glass, upper helm deck, twin satcom domes, warm glow windows, deep `0.98 m` draft grounding early on sandbars, `1.92×` armor, heavy low-end diesel rumble)
    - **12 Hull Skins & Liveries (`SKIN_DEFS`)**: Preserved all 5 existing IDs (`white`, `coral`, `carbon`, `lagoon`, `gold`) and added 7 cached procedural `512×256` `CanvasTexture` liveries (**`Riviera GT` twin racing stripes**, **`Search & Rescue` chevron**, **`Pacific Fade` ocean wave gradient**, **`Miami Sunset` horizon fade**, **`Riva Mahogany` varnished plank woodgrain**, **`Naval Splinter` geometric camo**, **`Emerald Regatta` gold pinstripe**), plus woven carbon twill bump map and metallic flake textures. Mirrored/clamped UV wrapping eliminates harsh mid-hull gradient seams across every boat length.
  - `src/shaders/ocean.js`: Added `uniform vec4 uHullDim` so the water cutout, hull ring, stern churn, and contact shadow adapt automatically to each boat's real beam, length, and keel depth (zero water flooding inside wide cats/yachts or oversized holes around the jet ski).
  - `src/game/openWater.js`, `index.html`, `src/styles/hud.css`:
    - Wrapped original `OW·01` hull geometry inside `ow01Hull` so fleet hulls swap lazily while preserving `readyplayer.me.glb` + retargeted `Xbot.glb` crew rigs intact.
    - Parameterized `step(dt)`, `hitSolid()`, `damageHull()`, `stepSand()`, `windTick()`, engine audio Hz, camera framing, `bowKnot` anchor, and crew seat positions from `curBoat`.
    - Upgraded the Boatyard modal with **`Fleet (6)` / `Skins (12)` / `Upgrades`** tabs, boat stat bars (`SPD`, `HND`, `STAB`, `ARM`), 2-column visual skin swatches, persistent save/load (`boatsOwned`, `activeBoatId`, `paintsOwned`, `paint` in `ow-save`), and a quick-open `⚓` / `Y` harbor button (blocked during races).
    - Renamed `.sh_skin.eq` → `.sh_skin.sel` to prevent colliding with the radio equalizer `.eq` class, and raised the vertical `#bar` responsive breakpoint to `860px` so the extra anchor button never overlaps the center speed pill on narrower screens.
  - `src/engine/multiplayer.js`: Synced `boatId` and `skinId` via Presence metadata & reliable JSON `ow-ctrl` (`hello`/`loadout`) with zero extra bytes on the 20 Hz binary state packet; remote peers render their real chosen boat & skin with mass-weighted 3-disc hull capsule collisions.
- **Why:** Players asked for richer boat skins and purchasable vessels whose distinct real-life hydrodynamics visibly interact with waves, wind, sand grounding, impacts, and multiplayer collisions without hurting frame rate or startup time.

## 2026-12-25 — Restore towering steep tsunami wall with stable buoyancy & GPU-safe sky lock (PR #30)
- **Branch:** `feat/restore-towering-tsunami-wall` (auto-merged to `main`)
- **What changed:**
  - `src/shaders/ocean.js`: Restored steep breaking tsunami wall profile (`front 460 → 175`, `back 2800 → 1750`), richer breaking crest foam (`smoothstep(.38, .90, vTsu)`), and deep emerald-slate wall-face absorption tint (`vTsu`) so the incoming wave looks massive and real.
  - `src/game/openWater.js`: Restored `L3/L4/L5` wall heights & storm chop (`L3 9.2 m`, `L4 10.2 m`, **`L5 Imposs 11.6 m · 12M WALL`** at `24 m/s` every `14 s`, `L4 wave 2.05`, `L5 wave 1.75`) while **keeping** PR #29's stability fixes (dynamic `wv` clamp `[-18, 32]`, stronger progressive buoyancy `imm 6.0 / lift 130 / follow 5.0`, max submersion `wy - 0.65`, dramatic climb pitch `±0.85`, surge push projected into `v`/`lat`, finite guards, `!MP.on` Auto-Cycle lock preventing `1.8 s` PMREM stalls, and hardened `drawRadar()`).
- **Why:** Players liked the original towering, real-looking tsunami wall better than PR #29's flattened `9.2 m / 460` wave, so we brought back the dramatic steep breaking wall while keeping the boat riding cleanly on top without GPU stalls.

## 2026-12-25 — Fix tsunami wave buoyancy, sky-cycle GPU stalls & NaN safety (PR #29)
- **Commit:** `c744f37` (merged from `fix/tsunami-buoyancy-sky-stability`)
- **Branch:** `main`
- **What changed:**
  - `src/shaders/ocean.js` & `src/game/openWater.js`:
    - **Smooth, surfable tsunami wall:** Widened the tsunami wave profile (front `160 → 460`, back `1650 → 2800`) in both GLSL `tsuH`/`tsuSlope` and JS `wave()`, tuned `L5 Imposs` chop/wall balance (`wave 1.85 → 1.05`, wall `9.2 m` at `20 m/s` every `16 s`, `L4 wave 2.15 → 1.45`), and tightened crest foam (`smoothstep(.52, .96, vTsu)`) to eliminate dark folded wave creases.
    - **Fixed boat sinking inside the tsunami wall:** Raised tsunami `wv` clamp (`[-9,9]` → `[-16,24]`), progressive buoyancy (`imm` cap `5.5`, lift `115`), and max submersion clamp (`wy - 2.3` → `wy - 0.58`) so OW·01 visibly rides on top of the wave crest instead of getting buried inside it.
    - **Fixed tsunami surge push & hull limits:** Applied the lateral wave push to `v`/`lat` (previously overwritten by `S.vx`/`S.vz`), clamped pitch (`±0.72`) and roll (`±0.68`), softened tsunami landing splash bursts, and added finite guards on `S.y`/`S.vy`/`S.p`/`S.r`/`v`/`lat`/`camY`.
    - **Stopped Auto-Cycle sky & GPU PMREM stalls during races:** Guarded `todMode === 3` with `!MP.on` in `loop()` so races keep their locked Storm Night sky instead of overwriting it to daytime and rebuilding HDR PMREM cubemaps every `1.8 s` on `Ultra`; rebuild environment once on `race()` start and only trigger lightning when `U.night.value > .6`.
    - **Hardened mini-radar (`drawRadar`):** Added finite fallback for `ch`, `rpx`, and `rpz` so compass `N`, coastlines, gates, hazards, friend arrows, and the tsunami crest line cannot vanish.
- **Why:** In `L5 Imposs` screenshot, OW·01 was buried `2.3 m` inside the razor-steep tsunami wall with folded water creases, `↻` Auto-Cycle was overriding Storm Night and triggering heavy `1.8 s` GPU cubemap rebuilds on `Ultra`, and `#rad` icons disappeared on non-finite heading.

## 2026-12-25 — Manual mouse-rotatable camera in all game modes (no auto-orbit) (PR #28)
- **Commit:** `42c928c` (merged from `feat/manual-mouse-camera-all-modes`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - **Removed auto-rotation:** Deleted `if (!drag) orbitYaw += dt * .14` from boat camera mode 3 and renamed `'Orbit camera'` → `'Free camera · Drag to rotate'`.
    - **360° mouse drag in ALL modes:** Enabled canvas drag rotation in **boat Chase (`mode 0`), High (`mode 1`), Helm first-person (`mode 2`, `±2.2 rad` yaw / `-0.40..0.78 rad` pitch), Free (`mode 3`)**, plus existing on-foot, bike, and beach-lounger views — works identically across single-player free-roam, multiplayer free-roam, and races.
    - **Hold angle without fighting the mouse:** Paused bike & strafing auto-follow for `5.5 s` after manual drag (`camDragAt`), smoothly centered the boat target when looking sideways/rear (`cos(orbitYaw)`), ignored drag/wheel when pause/shop/map overlays are open, and added `grabbing` cursor feedback.
    - **Mouse wheel zoom & double-click re-center:** Added smooth scroll zoom (`boatZoom`, `footZoom`, `restZoom`) and double-click canvas reset (`Camera centered`).
  - `index.html`: Updated pause/start control hints to mention mouse drag rotation, scroll zoom, double-click center, and `Tab` map.
- **Why:** Players previously could only drag the camera in boat mode 3 (which kept spinning automatically) or on foot, and wanted full manual mouse camera control across every game mode with zero automatic rotation.

## 2026-12-25 — Exciting race overhaul: 3D gates, rings, hazards, ramps, drafting, 4 formats, dynamic weather, tsunamis & L5 Impossible (PR #27)
- **Commit:** `aebf668` (merged from `feat/race-tsunami-impossible-modes`)
- **Branch:** `main`
- **What changed:**
  - `src/shaders/ocean.js`: Added `uniform vec4 uTsunami` (`dirX, dirZ, crestPos, height`) with asymmetric steep breaking-front wave displacement (`tsuH`/`tsuSlope`), shore attenuation, vertex varying `vTsu`, and white breaking-foam crest rendering (`tsuCrest`). Zero cost in free-roam (`uTsunami.w == 0` early-outs).
  - `src/engine/multiplayer.js`: Extended `startRace(goTs, level, seq, mode)` / `raceGo` / `onRaceStart` to sync race format (`sprint`, `circuit`, `beacon`, `elim`) across all players.
  - `src/game/openWater.js`, `index.html`, `src/styles/hud.css`:
    - **5 levels including `L5 IMPOSS · Tsunami Zone`:** `L3 Hard` triggers a mid-race tsunami, `L4 Pro` fires periodic multi-tsunamis, and **`L5 Impossible`** spawns continuous `10.8 m` tsunami walls every `14 s` (each wave re-centers ahead of/near racing boats), `$3,000` win prize / `$800` finish.
    - **Mid-race dynamic weather & lightning:** Progressive wave/wind gusts on `L2–L5`, smooth sunset→storm sky shift mid-race (auto-restored when returning to free-roam), and synced lightning flashes on `L4`/`L5`.
    - **3D course spectacle & interactivity:** Twin orange gate arches + checkered finish arch + faint next-gate preview, seeded floating cyan boost rings (`+34%` boost + burst speed), yellow/red hazard buoys (slow + splash), and course wave-jump ramps along straightaways (cached shared geometries/materials, cleanly disposed on race exit or host leave).
    - **4 race formats:** `Sprint`, `Circuit` (2 laps fitting 4-bit `gate`), `Beacon` (5 wide shifting gates), and `Elim` (22 s last-place knockout, cleanly tagged `OUT` so eliminated racers never outrank active finishers).
    - **Race feel & competitive hooks:** Wake slipstream drafting (`+12%` speed + `+14/s` boost regen), gate split deltas, wrong-way warning pill, 10 s finish countdown after 1st settles, session win crowns (`👑`), `localStorage` personal best times (`ow-race-pbs` + `#rr_pb`), and live map overlays (boost rings, hazard triangles, sweeping cyan/white tsunami crest line).
    - **Safety fixes:** Removed a duplicate `mpSelLevel`/`mpSelMode` declaration, cleared race objects/tsunami state on `onHostLeft`, fixed `#map_eye` level index clamp for `L5 IMPOSS`, and made `L4`/`L5` lightning restore cleanly on lag spikes.
- **Why:** Makes multiplayer races genuinely exciting, dynamic, and replayable across modes, live weather shifts, and escalating tsunami hazards culminating in an Impossible tsunami-only gauntlet.

## 2026-12-25 — Race island exclusion barrier & interactive nautical chart map (PR #26)
- **Commit:** `669afc3` (merged from `feat/race-island-barrier-and-map`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - **Race island keep-out barrier (`RACE_PAD = 9.5 m`):** During `MP.on`, boats smoothly deflect tangentially around islands in open water — zero beaching, zero hull damage (`damageHull` returns `false`), zero Captain ejection, and `enterFoot()` is blocked. `race()` starts every boat undamaged (`hullHp = 100`). Expanded `course()` clearance to `o.r * 1.32 + 34` so gates always spawn in open water.
    - **Upgraded mini-radar (`#rad`):** Auto-zooms (`290 m` on foot / `650 m` cruising / `980 m` racing), tinted ocean contrast, FOV sight wedge, real `edge()` island coastlines + sandy rims + dashed red race keep-out rings, full dashed race route with numbered gates & finish marker (`F`), directional friend heading arrows, and scale label.
    - **Interactive full nautical chart (`#map_ov`):** Click/tap mini-radar or press `Tab` (`Esc` closes cleanly before pausing) to open a zoomable/pannable North-Up chart (`320 m – 4.2 km`) rendering every island in view from `spec()` with real coastlines, reef halos, names, piers, shops/chests, full numbered race course, and named friend arrows.
  - `index.html` & `src/styles/hud.css`: Added `#map_ov` overlay markup/styles and enlarged clickable `#rad` (`126 px` desktop / `100 px` mobile).
- **Why:** Players shouldn't be able to enter, beach, or crash into islands during races, and the previous tiny flat grey radar lacked coastlines, race routes, auto-zoom, and an expandable map view.

## 2026-12-25 — Fair clock-synced race start, photo-finish winner & locked level waves/wind (PR #25)
- **Commit:** `9d93698` (merged from `feat/mp-fair-race-waves-wind`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`: Added RTT-compensated host wall-clock offset (`st: Date.now()` in `pong`, immediate `ping` on peer join, exposed `getHostClockOffset()`), reset cleanly on `leave()`.
  - `src/game/openWater.js` & `src/styles/hud.css`:
    - **Fair simultaneous `GO!`:** Host broadcasts `go = Date.now() + 4500`; guests compute `leftMs = go - (Date.now() + hostClockOffMs)` so every player launches simultaneously (`READY → 3 → 2 → 1 → GO!`, boost locked during countdown) with zero first-starter advantage.
    - **True fastest-time winner (`1.2 s` photo-finish window):** Delays winner fanfare & payout up to `1.2 s` (or until all finish) so the lowest synced elapsed time always wins rather than whoever sent the first packet.
    - **Level-driven waves & wind:** `L1 Easy` (`55%` waves, `25%` wind) → `L2 Med` (`105%`, `52%`) → `L3 Hard` (`160%`, `82%`) → `L4 Pro` (`215%`, `100%`). Automatically saves pre-race sea/wind and restores them when exiting to free-roam.
    - **Locked mid-race:** Disables `#bt_w`, `#bt_n`, sliders, `V`/`N` hotkeys, and ignores incoming `world` wave/wind overrides while `MP.on` is active.
- **Why:** Fixes start-latency advantage (first to start shouldn't automatically win), makes each race level genuinely harder via rougher sea/wind physics, and prevents changing wave/wind strength after a race starts.

## 2026-12-25 — Multiplayer race levels (L1–L4), End Race control & winner podium (PR #24)
- **Commit:** `ce2a362` (merged from `feat/mp-race-levels-end-winner`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`: Extended `startRace(goTs, level, seq)` / `raceGo` to sync race level and course sequence across players; added `endRace(reason)` / `raceEnd` broadcast + `onRaceEnd` callback so Host ending a race returns all players to free-roam together.
  - `index.html` & `src/styles/hud.css`: Added host level selector pills (`L1 Easy`, `L2 Med`, `L3 Hard`, `L4 Pro`), `End race` / `Leave race` buttons (in `#mpl` and a compact `#race_end` pill during races), and a `#race_res` podium/winner card with `Race again`, `Next level`, and `Free-roam` controls.
  - `src/game/openWater.js`: Added 4 deterministic `RACE_LEVELS` (`4/6/8/10` gates, scaling distance, turn tightness & cash prizes `$250–$1,500`), live finish-time-sorted leaderboard, winner detection with ascending fanfare & toast (`🏆 <NAME> WINS!`), payout awarding, and synced `endRace()` restoring normal beacons cleanly.
- **Why:** Players could not end an active multiplayer race, had no difficulty/level progression, and saw no winner announcement or podium standings when finishing.

## 2026-12-25 — Remove dummy crew from remote boats & seat real Captain GLB at helm (PR #23)
- **Commit:** `9055405` (merged from `fix/mp-remove-ghost-boat-crew`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Tagged `procMen` groups (`userData._isProcCrew = true`) and stripped both low-poly orange-vest dummy crew figures from the `ghost` remote boat template so parked/unmanned remote boats have clean empty seats.
    - When a remote friend is driving their boat (`!rOnFoot`), reused their existing `rig.cap` high-poly Captain GLB with `men[0].seatedQuats`/`men[0].seatedRawPos` seated at the helm (`x = -0.46`) — zero extra meshes or VRAM.
- **Why:** Screenshot showed two unwanted low-poly orange-vest crew figures still sitting inside the friend's amber boat even while the real high-poly friend stood on the beach beside it.

## 2026-12-25 — Sync remote friend held café drinks & sipping animations (PR #22)
- **Commit:** `75f4ab5` (merged from `fix/mp-sync-friend-drinks`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`: Packed held `drink` (`0..4`: none, coconut, mango, espresso, coldbrew) and `sipping` (`0|1`) into the unused upper 4 bits of existing packet `byte 2` (`gate` stays `0..6` in lower 4 bits) — **zero extra packet bytes** and **zero extra relay messages**.
  - `src/game/openWater.js`: Added cached `rig.drinkAnchor` (`loungeKit.createDrinkMesh`) and reused `_drinkSipPose()` so remote friends visibly hold and sip their exact drink while standing, walking, or reclining on a beach lounger (disposed cleanly on leave).
- **Why:** Friends' café drinks and sip animations were local-only and invisible to other players in multiplayer.

## 2026-12-25 — Remote friend tire tracks, footprints, boat furrows & seated bike IK (PR #21)
- **Commit:** `57c15be` (merged from `fix/remote-tracks-and-bike-rider`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Added optional `rootObj = walker` parameter to `_ikLeg()` and populated `toeL`/`toeR`/`soleH` on remote `boneWrap` so 2-bone Leg IK runs identically on remote Captain GLBs.
    - **Remote bicycle tire tracks:** Added `stampRemoteBikeWheel()` emitting curved rear & front treads (`tireTracks.stamp`), 3D sand furrows (`press`), rear-wheel kicked sand grains (`sandGrain`), and shallow-water ripples using the remote peer's actual bike tire width/knobby style.
    - **Remote walking/running footprints:** Stride-tracked alternating left/right prints (`stampFootprint`), 3D sand dimples (`press`), running heel flicks, and water ripples for remote friends on foot.
    - **Remote boat sand furrows:** Beached/moving remote boats now carve speed-scaled keel gouges (`press`), append to `boatScars` (visible at `43 m`, eroded strictly by live `swashAt`), and spill berm sand grains.
    - **Fixed remote cyclist pose:** Seated remote friends squarely on the saddle (`BIKE_GEO.SADDLE_Y + 0.038`), aligned bike slope pitch to terrain, locked both feet onto spinning pedals via `_ikLeg`, and locked both hands onto handlebar grips via `_reach`.
- **Why:** Screenshot showed the friend (`Sailor`) riding beside the player with no sand tracks behind his tires and standing straight through the bike frame instead of sitting & pedaling.

## 2026-12-25 — 12 beach loungers per island, exclusive seat occupancy & synced remote lounging (PR #20)
- **Commit:** `9df76d6` (merged from `feat/beach-lounger-seats-occupancy`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/lounge.js`: Added `opts.dy1`/`opts.dy2` per-chair sloped-sand grounding and `opts.torchSides` (`'both'|'left'|'right'|'none'`) so multi-pair resort lounge rows place tiki torches cleanly at the outer ends with zero extra dynamic lights.
  - `src/engine/multiplayer.js`: Exported `FLAG_REST = 128` using bit 7 of the existing `uint8` `flags` field (**zero extra packet bytes**).
  - `src/game/openWater.js`:
    - Expanded each island from `2` loungers to **up to `12` individual beach loungers** (**`8` side-by-side** in 4 parasol pairs on the main sunset beach + **`4`** in 2 pairs at the quiet cove), skipping pier/building zones cleanly and merging static geometry via `mergeStaticIslandMeshes(G)` (**zero extra draw calls**).
    - Converted each lounger into its own `rest` spot with `groupId` + `side` (`-1`/`+1`) so characters always enter/exit on the clear outer sand side away from the side table & parasol.
    - Added **`isSeatTaken(sp, ignoreWho)`** & **`findNearestFreeSeat()`** covering local Captain, AI partner Michelle, AND remote multiplayer players (`FLAG_REST` within `0.88 m`): no two people or partners ever sit in the same chair! Michelle prefers the open chair under the same umbrella and gracefully shifts to the next open chair when a friend is sitting there.
    - Added **`FLAG_REST` reclining pose** for remote Captain GLB peers (reusing `standQuats`/`standParentInv` + `_wbRot`/`_armRest` with lowered nametag height `1.48 m`).
- **Why:** Players asked for enough beach loungers so every player and partner can relax together, strictly on separate chairs without sitting on top of each other.

## 2026-12-25 — High-poly Captain GLB remote players, real bikes & compact nametags (PR #19)
- **Commit:** `41421d8` (merged from `feat/mp-highpoly-remote-captains`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Replaced the blocky placeholder box remote character with a **`SkeletonUtils.clone()`** of the already-loaded **Ready Player Me Captain GLB** (`readyplayer.me.glb`, zero extra network fetches, shared geometry/textures, lazy-built only while remote peers are connected).
    - Reused the retargeted **`Xbot.glb` MoCap clips (`idle`, `walk`, `run`)** via a per-peer `AnimationMixer` with smooth speed-scaled cross-fading, swimming forward pitch/kick, and shadow casting.
    - Added luminance-preserving **`tintRemoteSuitMat()`** (`Wolf3D_Outfit_Top` & `Wolf3D_Outfit_Bottom` only) so each friend wears a crisp tailored suit matching their boat livery while keeping real skin, beard, eyes, white shirt, rose lapel, hat & leather shoes untouched.
    - Upgraded the remote bicycle from boxy toruses to a real **`bikeKit.createBicycleRig(BIKE_DEFS[colorIdx])`** with spinning spoked wheels & crankset.
    - Shrunk floating overhead nametag (`256×48`, `sc = clamp(.32 + td*.014, .32, 1.65)`, `2.35×0.44` base) so close-up labels stay compact and readable instead of filling the screen.
- **Why:** Screenshots showed `sk spartan` connecting live over phone hotspot, but rendered as a low-poly orange box figure with a giant screen-filling nametag.

## 2026-12-25 — Supabase Realtime v2 binary relay + WebRTC hybrid for mobile hotspots (PR #18)
- **Commit:** `842c340` (merged from `feat/mp-supabase-relay-hybrid`)
- **Branch:** `main`
- **What changed:**
  - Provisioned dedicated free-tier Supabase project **`open-water-mp`** (`pzasjxzbhrtywwyxegnm`, `ap-south-1` Mumbai; zero DB tables, ephemeral Broadcast & Presence only, existing `mediflow` untouched).
  - `src/engine/multiplayer.js`:
    - Replaced `0.peerjs.com` signaling with **Supabase Realtime v2 WebSocket (`wss://`, port 443 TLS)** using the modern publishable key — **zero new npm dependencies** and removed the `117 kB` (`31.65 kB` gzip) `peerjs` chunk from the production build.
    - Enabled **instant binary relay (`vsn=2.0.0`, `0x03`/`0x04` 60-byte frames)** with zero per-frame allocations so phone hotspots, 4G/5G CGNAT, and strict Wi-Fi connect in `< 1–2 s` with zero NAT timeouts.
    - Added **Presence-based room discovery & disconnect detection** (instant room-not-found after `2.2 s` grace, 4-player cap, automatic guest kick if Host loses signal or closes tab).
    - Kept **transparent native `RTCPeerConnection` UDP upgrade** (`ow-ctrl` id `41`, `ow-fast` id `42`, signaled over Supabase Broadcast): LAN / open NAT upgrades automatically to 20 Hz direct `UDP` (`0` relay messages during gameplay); hotspot / CGNAT peers silently stay on Mumbai `RELAY`.
    - Added **adaptive relay tick rate** (`12 Hz` 2p / `9 Hz` 3p / `6 Hz` 4p) to stay comfortably within Supabase Free-tier `100 msg/s` limit.
  - `src/game/openWater.js` & `index.html`: Updated peer badge to show `UDP` vs `RELAY` and panel subtitle to `Free-roam + Race · P2P + Relay`.
- **Why:** Friend's phone hotspot screenshot showed `Could not reach TDFWZ (host closed or NAT blocked)` — carrier CGNAT and phone-hotspot AP isolation block STUN-only direct WebRTC P2P. Outbound TCP/443 `wss://` relay fixes both scenarios completely while preserving direct `UDP` P2P wherever NAT allows.

## 2026-12-25 — Keep multiplayer room signaling & heartbeat alive across tab switches/pauses (PR #17)
- **Commit:** `c2bcafc` (merged from `fix/mp-signaling-reconnect-heartbeat`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`:
    - Added automatic **`peer.on('disconnected') → peer.reconnect()`** recovery so `0.peerjs.com` idle/network drops never leave a host's room visibly "open" while rejecting new joiners.
    - Moved RTT `ping` + stale-peer watchdog out of `requestAnimationFrame` into a `2.5 s` **`setInterval`** heartbeat (cleared cleanly on `leave`) and raised stale timeout from **`8.5 s → 18 s`** so paused or backgrounded Host tabs never get falsely kicked or look dead.
    - Raised join timeout `14 s → 20 s`, added a `1.5 s` grace recheck on transient `iceConnectionState === 'failed'`, and showed `'Negotiating P2P with <CODE>…'` while ICE checks candidates.
- **Why:** Fixes players seeing `"closed or NAT blocked"` even while the host remained in the game with the room open (caused by background-tab `requestAnimationFrame` throttling tripping the `8.5 s` watchdog, or `0.peerjs.com` dropping the host's idle signaling WebSocket without auto-reconnecting).

## 2026-12-25 — Wider sand damage visibility (43 m) & wind-scaled footprint fade (PR #16)
- **Commit:** `a07744b` (merged from `fix/sand-draw-distance-wind-footprints`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Expanded `sandMesh` cell size `DC` `0.13 → 0.24` (same `181×181` vertex count, **zero extra GPU vertices/draw calls**), widening visible sand damage from `23.4 m` to **`43.2 m × 43.2 m`** (`±21.6 m` radius, full 100% strength out to **`19.4 m`** via `av * 10`, scrolling less often at `9.5 m`). Widened longitudinal boat scar length (`hl` `0.58 → 0.74`) and footprint dimple radius (`0.24, 0.30`) so troughs and prints stay smooth across the wider grid.
    - Added natural **wind-scaled footprint fade** driven by `windStr` (wet sand resists wind up to 45%): **Calm** = permanent, **Normal/Breeze** (`0.35`) ≈ `3.3 min`, **Mid/Windy** (`0.65`) ≈ `1.5 min`, **Strong/Gale** (`1.0`) ≈ `43 s` (a little faster, not instant). Active shore waves (`swashAt`) continue to erode both footprints and shoreline boat scars slowly; dry boat sand damage stays permanent.
- **Why:** Screenshot showed the boat trough fading out around `10–11 m` away at the edge of the `23.4 m` grid, and footprints should gradually fill in faster under stronger wind while remaining gentle in normal/mid wind.

## 2026-12-25 — Speed-scaled boat sand gouge, 280 persistent scars & live swash-only fade (PR #15)
- **Commit:** `3afaa70` (merged from `fix/speed-sand-damage-swash-fade`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - **Fixed mid-beach trough cutoff:** Raised `boatScars` ring buffer from `72 → 280` slots (spacing `0.22 → 0.28 m`, keeping up to **`~78 m`** of continuous boat trail instead of clipping at `~15 m`!), added a `0.35 s` `offSandT` grace window so brief bounces never break the trail, and gently rounded the deep-V hull profile (`1 - (|u|*0.72 + u²*0.28)`).
    - **Speed-dependent sand damage:** Scaled gouge depth (`dep`), hull width (`1.05..1.32 m`), outer berm height (`0.48..1.12×`), bow berm push, flying sand grains, and clods smoothly by `impactF = clamp(sqrt(max(0, sp - 0.05) / 14), 0.16, 1)` — slow manual pushes skim a shallow trough while high-speed beach slams carve deep channels with tall outer sand banks.
    - **Real-life swash-only slow erosion:** Dry sand troughs and footprints above wave reach **never fade back**. Only vertices, `boatScars` (`wash`), and `fpMesh` footprints actively touched by live **`swashAt(o0, x, z).active`** waves slowly erode (`0.014` per `1 s` for sand/scars, `0.012` per `0.5 s` for footprints — ~1–3 minutes of lapping waves, just like real beaches).
- **Why:** Screenshot showed the boat trough cutting off sharply at ~`15 m` (the old `72`-scar cap), carving max depth even on slow pushes, and erasing tracks uniformly below `defB < 0.24` instead of only where shore water actually hits.

## 2026-12-25 — Smooth walking camera & eliminate screen vibration (PR #14)
- **Commit:** `75b7016` (merged from `fix/smooth-walking-camera-bob`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Added damped vertical camera-target tracking (`footLookY`, reset cleanly on `exitFoot`) so micro-bumps from `sandMesh` ripples, footprint craters, and rock slopes no longer snap `look.y` or camera pitch every step (remains snappy during jumps/airtime).
    - Dialed down excessive walking head-bob (~3–5× calmer): third-person `bobY` `0.032 → 0.007`, `bobX` `0.020 → 0.004`, removed `bobY` from `look.y` so the horizon stays rock-solid; first-person `bobY` `0.036 → 0.012`, `bobX` `0.018 → 0.006`, softer `landCrouch` dip (`0.16 → 0.09`).
    - Softened `camLag` (`12.5 → 10.0`), ground clamp lift, rope `camHeave` (`0.07 → 0.03`), and `pullShake` (`0.14 → 0.04` third-person, `0.08 → 0.025` first-person).
- **Why:** Walking vibrated the whole screen on every stride (strong sinusoidal bob on both camera and look target + unsmoothed `footPos.y` tracking across sand depressions), making walking feel heavy and muddy.

## 2026-12-25 — Instant leave/host-close sync & realistic boat-to-boat collision physics (PR #13)
- **Commit:** `e06e67a` (merged from `feat/mp-leave-host-close-boat-collisions`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`:
    - Added explicit reliable **`bye`** broadcast before deferred `90 ms` socket teardown so leaving, refreshing, or closing a tab (`pagehide` / `beforeunload`) updates the host and remaining players immediately instead of waiting for WebRTC timeout.
    - When the **host** leaves or times out, all connected guests automatically exit the room, clear remote rigs, reset race/beacon state, and see `"Host closed the room — returned to solo."` (or `"Lost connection to host..."`).
    - Added a `lastSeen` **8.5 s heartbeat watchdog** to drop ghost peers after crashes or dropped Wi-Fi, plus `sendBump` / `onBump` reliable impulse sync.
  - `src/engine/wildlife.js`: Added `resolveSkiffBoatHit` with 3×3 hull-disc collision against moored/beached fishing skiffs (spring-damped offset around the mooring rope `±1.2 m`, wake rocking, splash spray, thud/scrape audio).
  - `src/game/openWater.js`: Replaced the simple `3.2 m` circle push in `netTick` with realistic **3×3 multi-disc hull capsule collisions** (`±2.05 m`, radius `1.18 m`) — catches bow-on, stern-end, broadside T-bone, and side-rub contacts with equal-mass momentum exchange (`e = 0.42`), rotational yaw torque, roll heel impulse, splash spray, `thud`/`scrape` audio, synced equal-and-opposite remote `bump` impulse (throttled `0.18 s`), and interaction even if a remote boat bumps your moored empty boat while you're on foot. Called `wildlifeMgr.resolveSkiffBoatHit` every physics step. Wired `onPeerRemove` and `onHostLeft` toast notifications and solo cleanup.
- **Why:** Fixes leaving players staying visible to the host, kicks guests cleanly when the host closes the room, and makes both multiplayer boats and moored harbor skiffs collide and shove each other realistically.

## 2026-12-25 — Fix persistent boat sand trough & missing walking footprints (PR #12)
- **Commit:** `f995563` (merged from `fix/persistent-sand-trough-and-footprints`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - **Persistent wider boat sand trough:** Widened `sandMesh` cell size `DC` `0.085 → 0.13` (same `181×181` vertex count, covering **`23.4 m × 23.4 m`**, >2× the area, with crisp `18` vertices across the boat hull and softer `av` edge fade reaching `10 m` out; `sandCentre` scroll threshold `3.8 → 5.5 m`). Added a 72-slot `boatScars` ring buffer so carved hull V-troughs re-stamp automatically whenever `sandCentre` scrolls back over the boat. Slowed wet-swash erosion (`defB < 0.35 → 0.24`, decay `0.1 → 0.025`, `flatSand` `0.90 → 0.97` so tracks fade gently over ~40–50 s instead of vanishing in ~6 s) and relaxed dry wall slump (`0.055 → 0.095`, `0.22 → 0.12`). Boosted trough depth/berm AO clarity (`-.106`, berm cap `+.165`, `flatSand` shade darkening `.22`, `dK` AO `*3.4`).
    - **Visible unbroken walking footprints:** Lowered `stepCharEnvInteract` ground-contact threshold `footClear < 0.135 → 0.088` and added a stride backup trigger (`footClear < 0.095 && hSpd > 0.35 && pDist > 0.44`) so walking/strolling/sprinting leaves alternating prints even when shoes skim low over flat sand. Raised `stampFootprint` decal height (`syF + .009 → +.016`), moved gentle toe-off mound slightly further back (`-.15`, `-.012`) so it never buries the fresh print, raised `FP_MAX` (`180 → 320`), and only faded prints truly inside the active swash (`wetF > 0.72`, `25–43 s`) so dry/mid-beach prints remain permanently.
- **Why:** Screenshot showed PR #11's fine sand looked great, but walking ~5 m away faded/scrolled the boat trough out of the `15.3 m` heightfield, wet-sand erosion wiped tracks in ~6 s, low-skimming stroll/walk steps kept `footClear < 0.135` stuck `true` (skipping footprints), and prints above the swash (`wetF > 0.45`) faded out in 8–14 s.

## 2026-12-25 — Replace corrugated sand textures with fine granular quartz sand & richer 3D sand particles (PR #11)
- **Commit:** `4d70777` (merged from `fix/granular-beach-sand-no-ripples`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Replaced `public/textures/sand_albedo.webp` / `sand_normal.webp` (which contained 14 baked corrugated sine-wave stripes!) on `isleMat`, `dM` (`sandMesh`), `sandBerm`, and `clods` with a seamless one-time `256×256` procedural **isotropic fine coastal quartz sand** albedo + Sobel grain bump normal (`fineSandTex` / `fineSandNormal`, zero repeating wave stripes, zero extra texture downloads or draw calls).
    - Dropped the corrugated `uSandH` parallax wind-ripple overlay inside `sandShade` in favor of pure multi-frequency fine quartz/feldspar/shell/mica micro-grain speckles, crisp dry-sand sparkles, wet shoreline sheen, and `flatSand` compaction darkening (`1. - flt*.16`, `roughnessFactor` smoothed to `0.74`).
    - Upgraded the dynamic 3D airborne sand particle pool (`gPts`: `NG 2200 → 3600` finer grains, default size `0.042 → 0.030`, settling life `0.65..1.40 s → 0.90..2.15 s`) and emitted fine grains spilling outward over the outer hull berms **even during slow manual rope/crew pushes** (previously `sp * 0.9 * dt * 60 | 0` emitted `0` grains below `~1.1 m/s`).
- **Why:** Inspecting `sand_albedo.webp` and `sand_normal.webp` revealed baked corrugated sine-wave stripes across the entire beach that interfered with footprints, tire tracks, and boat troughs (note: the user's screenshot was also captured prior to PR #9 deploying).

## 2026-12-25 — Fix multiplayer Join hanging at "Joining <CODE>…" (PR #10)
- **Commit:** `4a8b7e8` (merged from `fix/multiplayer-join-timeout-handshake`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/multiplayer.js`:
    - Fixed critical join lifecycle bug: `active = true` was previously set on `peer.on('open')` **before** the guest's `hostConn` opened, which disabled both the connection timeout and the `peer.on('error')` (`peer-unavailable`, etc.) abort handler and locked `connecting = true` permanently. Guests now stay `active = false` until `hostConn` emits `'open'`, and timeout (`14 s`), `peer.on('error')`, `hostConn.once('close')`, `hostConn.once('error')`, and `iceconnectionstatechange === 'failed'` all check `!settled` and cleanly reset `connecting = false` with an actionable error message.
    - Moved `attachFastChannel(entry, conn)` (`ow-fast`, `ordered: false, maxRetransmits: 0, negotiated: true, id: 42`) strictly inside `conn.on('open')` so it never interferes with PeerJS's initial SDP offer/answer handshake.
    - Added a 4th Google STUN server (`stun2.l.google.com:19302`), staged join status (`Joining <CODE>…` → `Linking P2P to <CODE>…`), and `console.warn` diagnostics on errors.
  - `index.html` & `src/game/openWater.js`: Increased `#mpi` `maxlength` (`5 → 128`) and added `parseRoomInput()` so pasting either a 5-char room code (even with spaces/lowercase) OR a full `?room=CODE` invite link works cleanly.
- **Why:** Fixes the Join button getting stuck forever on `"Joining <CODE>…"` reported in testing when the room code wasn't active, signaling returned `peer-unavailable`, or P2P handshake failed/timed out.

## 2026-12-25 — Carve real shadowed 3D boat trough directly into `sandMesh` & soften beach ripples (PR #9)
- **Commit:** `65ef847` (merged from `fix/real-3d-sand-boat-trough`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - Removed the unshadowed flat orange `tireTracks` `style = 3` decal slab from `stepSand` completely so the boat trough receives **real boat shadows, real ACES lighting, real quartz micro-grain, and zero hard rectangular edges**.
    - Fixed the clipping root cause in `press()`: clamped downward depression at **`-0.102 m`** (since `sandMesh` floats at `defB + 0.12 + defD`, previous `-0.16 m` troughs literally sank **underneath** the opaque base island mesh!), with smoothly heaped 3D displaced sand berms rising up to **`+0.145 m`** on both sides.
    - Added a per-vertex **`flatSand` (`defF`)** attribute on `sandMesh` (scrolled cleanly across `sandCentre` shifts, uploaded only for dirty rows `[a..b]`, eroded gently in wet swash) and wired it into `sandShade(sh, P, flatExpr)` so dragged hull tracks and footprints physically flatten away wind-ripples (`pomShadow`, `pomH`, `reliefAmp`) while keeping natural quartz sand speckles and damp-compacted darkening inside the trough.
    - Raised `sandMesh` upper beach fade from `1.6 m` to `2.6 m` so high dry beach tracks remain visible.
    - Softened the overly aggressive dark-brown zebra wind-ripple contrast across the entire beach (`occ` `2.8→1.45` cap `0.58→0.32`, `pomH` mix `.82..1.09→.90..1.06`, `reliefAmp` `*3.1→*1.75`).
    - Made `clods` smaller and flatter (`0.07`, scale `0.95, 0.26, 0.90`, `sandSurfaceY + 0.008`, `d * 0.45`).
  - `src/engine/bicycle.js`: Removed the unused `style = 3` flat orange shader branch and `vWP` varying (kept the `ny = 0` cross-stripe fix for `style = 2` bike skid marks).
- **Why:** Screenshot showed the PR #7 `ShaderMaterial` decal looked like an unshadowed flat orange rectangle slapped over harsh zebra sand ripples, while the actual 3D `sandMesh` trough was getting clipped below `defB` when deeper than `0.12 m`.

## 2026-12-25 — Serverless zero-lag WebRTC P2P multiplayer (PR #8)
- **Commit:** `44e602f` (merged from `feat/webrtc-p2p-multiplayer`)
- **Branch:** `main`
- **What changed:**
  - `package.json` / `package-lock.json`: Added `peerjs` (`^1.5.5`, 0 vulnerabilities) for serverless signaling handshake on GitHub Pages — dynamically imported ONLY when multiplayer is opened (0 bytes / 0 CPU cost in single-player).
  - `src/engine/multiplayer.js` *(new)*: Built a full P2P mesh WebRTC engine (up to 4 players: Host + 3 guests) using dual channels per peer on one shared `RTCPeerConnection`:
    - Reliable JSON control channel (`ow-ctrl`) for room membership, peer-list mesh wiring, world sync (`todMode`, `autoT`, `waveStr`, `windStr`), race countdown triggers, and `2.5 s` RTT ping probes.
    - Negotiated unreliable unordered UDP-like binary channel (`ow-fast`, `id: 42`, `ordered: false, maxRetransmits: 0`, `binaryType: 'arraybuffer'`) streaming compact **60-byte `DataView` packets at 20 Hz** (~1.2 kB/s per peer, zero head-of-line stalling, zero JSON GC).
    - Pre-allocated 8-slot snapshot ring buffers per peer, clock-offset tracking, adaptive jitter-buffer interpolation (`75–160 ms`), shortest-angle yaw interpolation, bounded velocity dead-reckoning (`<= 0.18 s`), and teleport snap (`> 30 m`).
  - `src/game/openWater.js`: Replaced the dead `window.claude.use('room')` stub (which hid `#mp` on GitHub Pages) with live P2P free-roam (boats, on-foot captains, and bicycles) plus synchronized 2–4 player 6-gate boat races. Cloned the clean lightweight `ghost` boat shell (captured before async GLB crew load — zero heavy `SkinnedMesh` clones, zero extra shadow-pass cost), built a sleek ~200-tri articulated remote captain + bike silhouette with distance LOD (captain hidden `>220 m`, spray `<160 m`), one-time cached `CanvasTexture` nametag sprites, geometry/texture disposal on leave, gentle boat-to-boat elastic bounce, host weather/time-of-day sync, colored radar blips, live RTT badge (`⚑ 2 · 28ms`), and `?room=CODE` invite-link pre-fill.
  - `index.html` & `src/styles/hud.css`: Restyled `#mp` as **`⚑ Multi`** with player name input, **Host room**, **5-char Code + Join**, **Copy link**, live colored peer list with RTT/UDP status, **Start race** (host), and **Leave**.
- **Why:** Enable real low-lag multiplayer natively on static GitHub Pages without dedicated game servers, keeping single-player startup and FPS unaffected.

## 2026-12-25 — Replace tire-like boat tracks with smooth full-beam V-hull drag trough (PR #7)
- **Commit:** `54354f5` (merged from `fix/boat-hull-drag-trough`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/bicycle.js`: Added dedicated `style = 3` mode to the existing single-draw-call `tireTracks` shader representing a **full-beam deep-V fiberglass hull drag trough** — smooth wide flattened sand bed (obliterating underlying beach wind-ripples across the hull bottom), central V-keel groove, subtle continuous longitudinal strake/chine glide lines, rounded sunlit outer displaced-sand berms, and analytic cross-section slope normals (`ny = 0`). Also removed the transverse `cos(vUv.y * 28.)` rubber-lug cross-stripes from `style = 2` bike skid furrows.
  - `src/game/openWater.js`: Replaced the twin narrow `±0.62 m` (`width = 0.72`) tire-style boat stamps in `stepSand` with one wide `2.68 m` `style = 3` hull trough every `0.26 m` (`length = stepL * 1.48`, seamlessly feathered `0.18` overlap, half the ring-buffer usage so marks persist ~96 m). Flattened sand `clods` geometry (`scale 1.2, 0.34, 1.0`), matched beach sand tint (`#d4bc88`), and grounded them onto `sandSurfaceY + 0.014` along the outer berm edges instead of floating dodecahedra.
- **Why:** Screenshot showed the PR #6 twin `style = 2` strips looked like ladder-ribbed rubber tank/tractor tire tracks with untouched wavy sand ripples running straight down the middle, plus two floating faceted brown clod pebbles.

## 2026-12-25 — Fix bicycle gravity/airtime, saddle seating, mount/dismount & boat sand drag tracks (PR #6)
- **Commit:** `565148b` (merged from `fix/bike-gravity-saddle-mount-boat-sand-tracks`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`:
    - **Saddle seating:** Anchored `poseRiderOnBike` sit-bones squarely on the padded leather rear saddle (`SADDLE_Y + 0.038 + sc*0.075 - sb*0.035 - landDip*0.55`, `SADDLE_Z - 0.025 + sc*0.045 - brk*0.03 + sb*0.04`), eliminating the forward offset that hovered the rider over the frame crossbar; tightened standing-climb trigger (`speed > 1.8`, `slope > 0.12`).
    - **Gravity, airborne physics & pier drop-offs:** Added `vy`, `air`, `airT`, `landDip`, and `lastDryX/Y/Z` to `bike` (reset cleanly in `removeActiveBike`, `spawnAndRideBike`, `mountParkedBike`, `finishBikeDismount`). Replaced the hard `max((hF2+hR2)/2, wave - 0.28)` ground clamp with real ballistic gravity (`14.2 m/s²`), pier-edge/crest launch (`dropGap > 0.22` or wheel drop `> 0.55 m` — prevents rear wheel pinning on pier deck while front wheel plunges vertically), unobstructed horizontal flight over water while airborne, clamped land pitch (`±0.52 rad`), landing suspension dip + thud + sand puff, and deep-water splashdown auto-dismount into swimming with safe bike recovery at `lastDryX/Y/Z`. Guarded tire track decals and rolling audio with `!bike.air`.
    - **Mount & dismount animation:** Implemented `mountState === 'mounting'` (`0.52 s`) and `'dismounting'` (`0.48 s`) with left-side standing hip/foot anchors, handlebars reached first, kickstand smoothly folding/dropping (`-1.35 * ksU`), gentle bike tilt, and quadratic Bezier right-leg swing arc cleanly over the rear saddle (using scratch vectors for zero per-frame GC). Immediate `quiet`/fast/airborne dismount preserved.
    - **Boat drag tracks on sand:** Expanded `sandAt` shoreline margin (`shoreOf < 1.8`, `y > -0.15 && y < 2.6`), lowered boat drag threshold (`0.08 m/s` while rope-tied or crew-pushing, `0.28 m/s` otherwise), deepened deformable V-hull `press()` furrow (`wetS ? 0.11 : 0.16`, `hw = 1.32`), and stamped twin parallel bilge/keel striated drag furrows (`±0.62 m` side offset, `style = 2`, width `0.72`) every `0.22 m` using the existing single-draw-call `tireTracks.stamp(...)` instanced decal pool.
- **Why:** Fixes all four gameplay/visual physics bugs reported in testing screenshots: hovering forward off the bicycle saddle, zero bicycle gravity / vertical pier nose-dive, instant teleport mounting/dismounting, and missing visible sand drag tracks when pushing/pulling the boat across the beach.

## 2026-12-25 — Fix HUD overlap, floating string lights, skiff collision, rock dome & pier climb (PR #5)
- **Commit:** `f31a59f` (merged from `fix/hud-stringlights-skiffs-rockdome-pierclimb`)
- **Branch:** `main`
- **What changed:**
  - `src/styles/hud.css`: Stacked `#wh_p` (`WHISTLE BOAT`) and `#call_p` (`CALL PARTNER`) cleanly at `right: 12px` above `#bar` (`bottom: 62px / 98px`) instead of `right: calc(12px + 292px)` so they never overlap the bottom-right toolbar; raised `#rpop,#wpop,#wdpop` to `z-index: 8`.
  - `src/game/openWater.js`: Anchored pier festoon string lights strictly onto actual placed lantern collars (`y = 3.50`, `pz = 15`, `25`, and dynamic `lastLPz`) instead of hardcoded `min(pierLen+4, 36)`, and removed the broken `b1 -> b3` beach-spanning floating wire. Softened `graniteTex`/`graniteNormal` repeat (`1.5, 1.5`). Added `dome`/`baseY` support to `addOBBSurf` for natural curved rocks (`rTop = y + max.y * sy * 0.92`). Called `wildlifeMgr.resolveSkiffCols` alongside `resolveBoatCol` in walking, boarding, crash-slide, and bike loops.
  - `src/engine/wildlife.js`: Added `resolveSkiffCols(pos, rad)` so players can no longer walk straight inside moored/beached fishing skiffs (still jumpable onto thwarts above `y + 0.62`); trimmed painted gunwale rub rails (`4.55 -> 3.92`, `x: ±0.77, z: -0.32`) flush inside hull sheer.
  - `src/engine/humanCharacter.js`: Added elliptical dome-height falloff inside `querySupportSurface` for `sf.dome` boulders so feet follow curved stone slopes instead of floating on a flat rectangular air shelf; fixed `stepClimbMotion` `climb` trajectory to hold the climber cleanly outside the vertical pier edge (`hangOff = 0.56 m`) while pulling vertically above deck height (`ledgeY + 0.04`) BEFORE stepping forward, preventing knees/hips from clipping through timber pier beams.
- **Why:** Fixes all five visual/physics bugs caught in testing screenshots (HUD button overlap, floating pier/beach light wires, floating feet on sloped boulder edges, walking through moored skiffs, and clipping through the pier side when climbing out of water near the fisherman).

## 2026-12-25 — Replace wood-grain rock texture with coastal granite, remove clipping cap & differentiate NPCs (PR #4)
- **Commit:** `6d73fbe` (merged from `fix/granite-tex-npc-distinct-cap-wrench`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`: Replaced the wavy concentric wood-grain `rock_albedo.webp` / `rock_normal.webp` on `rockM` with a seamless one-time `256×256` procedural speckled coastal granite albedo + Sobel micro-bump normal map (`shale_granite_v5`) — real quartz/feldspar/mica mineral flecks and zero tree-ring ripples!
  - `src/engine/npcs.js`: Removed the clipping red saucer cap from `boatyard` and `bike` mechanics (raised `pier` fisherman's straw hat cleanly above hair curls at `y = 0.172`). Differentiated all 3 male NPCs via luminance-preserving `onBeforeCompile` uniform & hair recoloring (preserving fabric folds/stitching while turning `boatyard` into a tall navy-jacket mechanic with dark apron, `bike` into a leaner crimson-jersey mechanic with chestnut hair and no apron, and `pier` into a weathered sea-teal fisherman with silver-grey hair/beard and straw hat) plus distinct skin tints & builds. Seated the mechanic's wrench handle deeper into the curled right fist (`y - 0.042, z + 0.068`, `PI * 0.48`) and shifted the brass impeller directly beneath the wrench jaw (`-0.04, 1.13, 0.60`).
- **Why:** Fixes rocks still reading like dark wood stumps due to `rock_albedo.webp`, removes the red cap clipping through the mechanic's curls, tightens the wrench grip in hand, and makes boatyard/bike/pier NPCs visually distinct people instead of olive-sweater clones.

## 2026-12-25 — Fix male NPC human GLB, barista arm poses/pitcher, granite rock look & OBB fit (PR #3)
- **Commit:** `25b103c` (merged from `fix/male-npc-glb-barista-pose-granite-rocks`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/npcs.js`: Replaced failing `male` URLs (which had fallen back to the backwards green armored `Soldier.glb`!) with the verified CORS-safe pinned Ready Player Me `male.glb` (`@0eafdd9c4c10db079de2656c3eb59212a2fb7f63/public/male.glb`, 200 OK) and placed pinned `female.glb` first; added relaxed finger curl on GLB hands; stopped barista cross-chest/straight-arm zombie poses by keeping the non-working hand calmly at the counter edge (`±0.26, 1.04..1.08, 0.30..0.38`) and bending working arms closer; upgraded the espresso pitcher to brighter satin stainless (`#e2e8ec`, `roughness: 0.26`, `metalness: 0.62`, `1.22×` scale) so it reads clearly day and night.
  - `src/game/openWater.js`: Desaturated and brightened `rockM` into cool sunlit coastal granite grey (`shale_granite_v4`, `normalScale: 0.68`) so rocks no longer read like dark mahogany wood grain at sunset; widened rock `OBB` half-extents from `0.92×` to `1.00×` so shoes never clip rock corners; tiled `terrazzoTex.repeat.set(3, 1)` so bar countertops don't stretch into horizontal stripes.
  - `src/workers/terrain.worker.js`: Kept beach boulders slightly more natural (`0.65..2.05` scale) and widened harbor landing clearance (`vClear: 28`) so huge boulders don't crowd the boat beaching shore.
- **Why:** Fixes the backwards green armored soldier shown in boatyard/bike shops, awkward barista crossed hands & dim pitcher, mahogany-wood-looking sunset rocks, and stretched café countertop textures caught in testing screenshots.

## 2026-12-25 — Fix coastal rock collider, faceted normals, and dark shading (PR #2)
- **Commit:** `da000ae` (merged from `fix/coastal-rock-collider-and-shading`)
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`: Replaced the undersized unrotated rock circle collider (`r = 0.84 * s`, `rTop = y + 0.74 * sy`) with a rotated `addOBBSurf` fitted directly to `rockG.boundingBox` (`hw`/`hd` scaled `0.92×`, offset center `_rkCX`/`_rkCZ`, exact `ryaw` matching `instArr`, `rTop = y + max.y * sy * 0.86`). Adjusted `rockM` base color (`#e8e3d9`), `normalScale` (`1.15`), and wet-zone height (`-0.08..0.38 m` with lighter `vec3(.58,.62,.58)` tint, `shale_wet_v3`) so dry beach rocks stay sunlit grey-tan instead of turning black-brown.
  - `src/engine/foliage.js`: Added position-keyed smooth normal welding inside `createCoastalRockGeo()` (since `IcosahedronGeometry` is non-indexed and previously produced harsh flat facets) while keeping exact strata UVs and vertex colors; lifted vertex AO (`creviceAO` `0.68..1.04`, `topLight` `0.78..1.05`) and computed `boundingBox`.
  - `AGENTS.md`: Updated workflow rule to always open a PR detailing what/why, then automatically squash-merge to `main` and watch the GitHub Pages deploy without waiting for manual merge.
- **Why:** Fix the player clipping deep into elongated beach rocks, harsh low-poly faceted shading, and overly dark mud-brown dry rocks reported in testing; keep PR history while automating merge + deploy per user request.

## 2026-12-25 — Fix NPC prop-holding & rest hands + Pass 3 ALU shader polish (PR #1)
- **Commit:** `52223a6` (merged from `fix/npc-holding-ik-and-pass3`)
- **Branch:** `main`
- **What changed:**
  - `src/engine/npcs.js`: Replaced independent prop trajectories + hardcoded RPM Euler rest offsets with always-on, damped local-space 3D hand targets (`_curL`/`_curR`) and neutral wrist resets (`q0.handL`/`q0.handR`). Locked held props (`pitcher`, `wrench`, `rodGrp`) directly onto the live `handR` palm via `worldToLocal` while held, then set them smoothly down on the counter while both hands ease to natural relaxed counter-edge rest (`±0.20, 1.08, 0.40`). Fixed elbow pole vectors (`±0.42, -0.82, -0.35`) to stop outward chicken-wing twists and keep arms comfortable inside reach.
  - `src/game/openWater.js`: Added ALU-only `enhanceCrewMaterial` upgrades (gradual dry-sand dusting on lower legs/shoes via `uSandDust` that washes off in water, sunlit backlit skin subsurface scattering rim, and subtle grazing fabric sheen — zero extra meshes/texture fetches); upgraded `rockM` wet zone with subtle intertidal algae/olive-slate tinting (`shale_wet_v2`); added lightweight sunlit backlit translucency (`swaySSS`) to `bushM` and `hardCanopyM`.
  - `src/shaders/ocean.js`: Added a single-sample cheap `vn()` soft cloud horizon tint inside `fastSkyRefl` for `Low` detail (`detail <= 3.5`) so reflected skies aren't flat gradients.
  - `AGENTS.md`: Updated workflow rule to always push to a feature branch and open a Pull Request detailing what changed and why.
- **Why:** Fix NPCs failing to actually grip props and holding hands awkwardly after finishing tasks (as reported in testing), complete Pass 3 with zero extra render passes or `PointLight` loops, and switch to Pull Requests so every change and its rationale are easy to inspect on GitHub.

## 2026-12-25 — Fix pendant lamp cones & Pass 2: living NPCs, skiffs, fish, and shorebirds
- **Commit:** `9ca85d7`
- **Branch:** `main`
- **What changed:**
  - `src/engine/props.js`: Removed the hard-edged additive `lampConeG` / `lampConeM` light-ray cone meshes from hanging pendant lamps in the café, boatyard, and bike shop while keeping the glowing bulbs, backlit signs, and warm `shopLight` / `cafeLight` illumination intact (also trims transparent cone overdraw/draw calls).
  - `src/engine/npcs.js`: Added smooth pose damping across barista/mechanic/fisherman phase transitions, subtle weight-shifting hip sway and knee micro-flex on GLB NPCs, deterministic per-island outfit hue/lightness variation, and lightweight scratch-vector 2-bone arm IK targeting the live pitcher, drink cup, wrench, and fishing rod when the player is within `24 m`.
  - `src/engine/wildlife.js`: Upgraded moored skiffs from 2-point to 4-corner wave buoyancy sampling (`bow`/`stern`/`port`/`starboard`), decaying wake sway when the player boat passes within `18 m`, and 10-segment sagging catenary `THREE.Line` mooring ropes tied to the nearest pier starboard iron bollards (updated only when `d < 95 m`, geometry disposed on island unload). Replaced fixed fish ellipses with lightweight 26-fish boids schooling (separation, alignment, cohesion, basin tether, and boat/player evasion) when `dDock < 95 m`.
  - `src/engine/birds.js`: Added occasional beach foraging hops with parabolic vertical arc while perched (grounded to `sandSurfaceY`), smoothly damped wingbeat `action.timeScale` transitions between states, and dynamic turn-rate banking while circling.
- **Why:** Fix the unwanted hard-edged yellow light-ray triangles under pendant lamps shown in testing, and make harbors, wildlife, and NPCs feel naturally alive while staying within the zero-extra-render-pass, zero-extra-`PointLight`, zero-GC-allocation performance budget.
- **Verification:** Local `npm.cmd run build` succeeded in 4.48s (`dist/assets/index-DaVROhun.js` 497.61 kB / 184.13 kB gzip, +2.32 kB gzip vs Pass 1).

## 2026-12-25 — Pass 1: perf-safe graphics, shadows, and physics polish
- **Commit:** `1441cf3`
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`: Tightened on-foot directional shadow frustum from `±24 m` (`far: 96`) to `±12 m` on Low/Med/High and `±16 m` on Ultra (`far: 72`) with `setQuality` sync; repurposed the existing `boatLight` slot as a live bicycle headlamp beam at dusk/night when riding (`distance: 12`); updated `stepBike` to ground `bike.y` and `bike.pitch` at the post-move front/rear wheel midpoint and added subtle sand-skid fishtail wobble; passed existing `sandGrain` callback into `createWildlifeManager`.
  - `src/engine/npcs.js`: Added one shared zero-shadow-cost soft contact-shadow blob decal under every NPC and toggled `castShadow` only on nearby visible GLB NPC meshes (`dist < 22 m`, cached in `npc.glbMeshes`).
  - `src/engine/birds.js`: Added one shared soft contact-shadow blob decal under each shorebird that follows the sand/pier height beneath it, hides in the planar mirror pass, and scales down smoothly with altitude (removed on island unload).
  - `src/engine/wildlife.js`: Aligned beach crabs to the live local sand surface normal using scratch quaternions, added alternating leg-lift gait, smooth defensive crusher-claw raise when fleeing, and fleeing sand puffs via the existing `sandGrain` emitter.
  - `src/engine/humanCharacter.js`: Extended proximity wall hand-bracing in `applyHumanEnvAwareness` from `obb` boxes only to cylindrical/circle colliders (palm trunks, pier pilings, lighthouse base, barrels, boulders).
- **Why:** Higher visual sharpness, grounding, and physical responsiveness across characters, NPCs, wildlife, and the bicycle with zero extra render passes, zero extra `PointLight` shader loops, zero per-frame allocations, and existing character architecture kept intact.
- **Verification:** Local `npm.cmd run build` succeeded in 4.57s (`dist/assets/index-BrASXtOl.js` 491.78 kB / 181.81 kB gzip, +1.42 kB gzip vs baseline).

## 2026-12-25 — Set up push changelog and repo guidelines
- **Commit:** `4b22d37`
- **Branch:** `main`
- **What changed:**
  - Added `CHANGELOG.md` (this file) to keep a chronological record of every push.
  - Added `AGENTS.md` documenting repository rules, push-logging requirements, build/deploy workflow, and character architecture guardrails to keep intact.
- **Why:** Requested ongoing repository management with a clear written record of what changes are made and why on every push.

## 2026-12-25 — Initial commit: Open Water (RAGE Edition)
- **Commit:** `349743d`
- **Branch:** `main`
- **What changed:**
  - Imported all 75 project files from `open-water-rage-github-ready.zip`, including Three.js/Vite source, `public/textures/` pre-baked WebP PBR assets, `scripts/`, `vite.config.js` (`base: './'`), `.github/workflows/deploy.yml`, and generated `package-lock.json`.
  - Created public repository `yr-gitpro/open-water-rage` and enabled GitHub Pages with source set to GitHub Actions (`build_type: workflow`).
- **Why:** Initial publication and live GitHub Pages deployment at `https://yr-gitpro.github.io/open-water-rage/` for browser testing.
- **Verification:** Local `npm install` (0 vulnerabilities) and `npm run build` passed; workflow run `51715535912` passed (`build` 14s, `deploy` 11s); live URL returned `200 OK`.
