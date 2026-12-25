# Mech Storm Changelog

## 0.8.1 (Dec 25, 2026; live): Horde Rework And Shared Studio Look
Jacob, 25 Dec: "all live." The public game moves from 0.6.6 to 0.8.1 and takes everything below that was on the test page (0.7.0 to 0.7.3, Controller Feel).
- 0.8.0: shared studio look on gaming PCs, aliens with their own skin that melt into the ground, painted steel on STORM-7, real broken concrete, sunset sky.
- 0.8.1: the sun's shadow follows the camera in whole shadow-pixels (lib/jss-light.js 0.1.0), so shadow edges stop crawling. `?light=0` gives the old behaviour for comparison.

## 0.7.2 (Dec 21, 2026)
- Pointer stays visible on menus; hides only in play once a controller or light gun is used (Jacob, 21 Dec).

## 0.7.1 Speed Pass
Jacob, Dec 21: every game should run as smoothly as Steel Badge and Dead Man's Hand, 100+ fps. Mech Storm goes first.
- No frame cap. 0.7.0 held every screen at 60 fps; the game now runs at the screen's refresh rate.
- The sun's shadow map (4096, Full tier) is redrawn every other frame, the way Steel Badge does it: still shadows are unchanged, moving ones trail by one frame (under 10 ms at 100+ fps). Same size and sharpness as 0.7.0.
- Measured (headless Chrome on the RTX 4060, 1920x1080, Full tier, 320-alien swarm with the bot playing, two runs each, other sessions also on the GPU): frame cost median 5.3 to 5.5 ms (was 6.7 to 7.5), slowest 5 % 7.8 to 7.9 ms (was 9.5 to 12.0); uncapped it ran 132 to 163 fps.
- Tried and dropped: merging the skyline buildings. They are almost always outside the camera, so it saved no draw calls. The destructible buildings (about 435 meshes, the bulk of the 500+ draw calls) stay separate pieces because the smash system breaks them apart piece by piece.

## 0.7.0 Horde Rework Step 1 And PC First
- Alien infantry swarm drawn with shared models, guns that fire on their own, scrap as XP and level-up cards (rework step 1).
- PC first (Jacob, Dec 20). A gaming GPU (NVIDIA, AMD, Apple) gets the Full tier: up to 320 aliens with shadows, 4096 sun shadow map, 8x texture filtering, antialiasing, 1.25 render scale. Intel graphics, software renderers and touch devices get Lite (120 aliens, lighter shadows and particles). `?tier=full` or `?tier=lite` forces one.
- Touchscreen laptops now count as PCs. The game used to treat any screen that supports touch as a tablet, which on a touch-enabled Windows laptop turned off mouse aim, showed the touch sticks and dropped to Lite. The main pointer now decides; a finger on the screen switches to touch controls and moving the mouse switches back.
- HUD, level-up cards and menus scale with the screen on PC: drawn for 1920x1080 and 1.33x at 2560x1440 (they stayed 1080p-sized before, so tiny on a 1440p monitor). The weapon keys bar is a little wider, so the Space chip no longer runs into "Jump Jets".
- Frame rate (headless Chrome on the RTX 4060, Full tier, 320 aliens forced): 2560x1440 holds 60 fps once the swarm is full; 1920x1080 measured 42 to 60 while other sessions were loading the same GPU. Jacob's own play on PC is the sign-off.
- Fixed: the swarm could be culled from the camera while still casting shadows (ghost shadows). A `//` note in the middle of a line had swallowed the code after it.
- `tools/pccheck.mjs`: headless PC check (needs `playwright-core`; set `MS_ROOT` when running it from another folder): touchscreen-laptop detection, HUD layout at desktop sizes, Full-tier frame rate on the RTX).

## 0.6.6 (Dec 24, 2026; live) and 0.7.3 (test page): Visible Touch Sticks
Jacob, 24 Dec: "No touch control in mech storm." The sticks worked but were invisible until a thumb was down.
- Both sticks are always on screen on touch, labelled Move and Aim And Fire. A touch anywhere on that half still moves the stick under the thumb.

## Controller Feel — 2026-12-24 (test page only, /beta/)
Jacob, 24 Dec: "Remap the controls and optimise. Trigger shoot, bumpers do whatever." The right trigger already shoots here, so this is feel only.
- Moving and aiming use a round dead zone, so diagonal aim no longer sticks to up, down, left and right.

## 0.6.5 (Dec 21, 2026)
- Pointer stays visible on menus; hides only in play once a controller or light gun is used (Jacob, 21 Dec).

## 0.6.4 (Dec 20, 2026) Dropship Facing
Jacob: "There's a ship flying around backwards in the sky." The dropship model's nose points -Z while the game treats +Z as forward, so it flew tail first. Enemy types can now carry a `turn` to face their model the right way; `tools/nose.mjs` prints where a model's cockpit and tail parts sit.

## 0.6.3 (Dec 20, 2026) No Shots From Off Screen
Enemies only shoot at you once they are on screen. Tank (56) and striker (62) range reached past the top and bottom of the view, so hunters shelled you before you could see them. They still close in and still shoot buildings from anywhere.

## 0.6.2 (Dec 20, 2026) Review 1 Fixes
From the first Visual Editor bot capture (Mech Storm Review 1).
- Threat arrows stay in the clear space between the top plates and the weapon cards or touch buttons; they no longer sit on the ward bar or Jump Jets.
- A wave no longer shows "Cleared" while its last group is spawning (the wave-end check counted enemies before that frame's spawn). Those enemies used to roam through the break.
- Faster start: Deploying lasts 1.2 s (was 2.5 s), and each wave's first group lands about 75 units out on your nearest road, just off screen, instead of at the map edge.

## 0.6.1 (Dec 20, 2026) Hidden Pointer
Mouse pointer hides once a controller or light gun is used; moving the mouse brings it back.

## 0.6.0 (Dec 20, 2026) Controller Support
Jacob: "Confirm that all games have controller support and are fully mapped." Mech Storm had none; it now plays start to finish on an Xbox or PlayStation controller.
- Left stick steers the legs, right stick twists the torso (with the same aim assist as the touch stick; let go and the torso holds its aim).
- Right trigger fires the guns, RB fires missiles, LB calls artillery, A or the left trigger fires the jump jets, Start pauses.
- Between waves, D-pad left, up and right take upgrade cards 1, 2 and 3; the cards show the arrows while you play on the pad.
- Every menu works on the pad: the D-pad or left stick moves a glowing frame, A selects, B goes back, Start deploys from the title, redeploys from game over and resumes from pause. A on the version number opens the change list.
- While the pad is in use the weapon bar shows RT, RB, LB and A (R2, R1, L1 and Cross on PlayStation), the mouse reticle hides, and the title screen lists the controller map. Touching the screen, clicking or pressing a key hands control straight back.
- Fixed: the upgrade cards could stay on screen over the game over screen or the title if you died or quit during a break.

## 0.5.2 (Dec 18, 2026) iPad Touch And Clean Debris
- iPad touch controls: an iPad that reports itself as a Mac (its normal Safari setting, or with a keyboard or trackpad attached) now gets the thumb sticks and buttons. Any screen also switches to touch controls the moment a finger touches it.
- Debris from falling buildings lands on the pavement or down on the road (it used to hover over the road) and bounces off the buildings next door instead of passing through them.
- Fallen pieces crumble into the rubble pile instead of sinking through the street, which left slivers poking out of the pavement.
- Buildings sit 1 cm above the pavement, so models with their own base plate no longer flicker against it.

## 0.5.1 — 2026-12-18 · iPad Screen Fit
- On the iPad played from the Home Screen, the game no longer runs past the bottom of the screen. The Home Screen fix from Dec 16 (stretch to the full screen height, made for the iPhone's black strip) now runs on phones only; on the iPad it pushed the bottom controls off the screen and made the HUD jump. Same fix as Crumple Zone 0.9.19, which Jacob confirmed on the iPad.

## 0.5.0 (Dec 18, 2026) Building Destruction
- Buildings break apart instead of sinking into the ground:
  - Heavy hits (missiles, artillery, big guns) knock chunks out of the walls where they land, with dark hollow floors showing behind.
  - A building that falls topples away from the last blast and comes down in pieces that tumble, bounce, pile up in the street and throw up dust.
  - Loose rubble clears away after a few seconds so the streets stay passable.
- Each building model is sliced into chunks once while the game loads, so the first hit never stalls the fight. Phones use bigger chunks.

## 0.4.0 (Dec 18, 2026) Our Own Enemy Mechs
- A new enemy force made for Mech Storm (Meshy, cut into walking parts in Blender), in black and blood red so it never looks like your orange STORM-7:
  - Raider: light and quick, twin forearm autocannons and a small missile pod.
  - Striker: two big shoulder rocket boxes and forearm rocket tubes.
  - Elite: spiked heavy armour, a siege cannon over the shoulder and arm blasters.
  - Warlord (boss): gatling arm, plasma cannon arm and twin missile racks.
- They walk the way STORM-7 does: each foot plants and stays put, the legs follow the movement and the torso turns to aim at you. Their gun arms kick back when they fire; big ones shake the ground as they step.
- Wrecks slump forward and burn instead of freezing in place.
- Same download size as the old enemy models (about 2.8 MB for all four).

## 0.3.3 (Dec 16, 2026)
- Fills the whole iPhone screen when played from the Home Screen. Newer iOS left a black strip along the bottom that could hide bottom buttons; the game now stretches to the full screen height (the fix Storm Talon got on Dec 13, now in every studio game).
- After turning the phone, full-screen layers no longer keep the height from the other way round (which pushed menus and the turn card's message off the screen).
- The Turn Your Phone card clears promptly after you turn the phone, and looks again once the turn settles, so it can't hang around when iOS reports the old screen size for a moment.

## 0.3.2 (Dec 15, 2026)
- Faster download: the city buildings and STORM-7 now ship compressed (Draco), 3D models 24.8 MB → 14.9 MB. They look the same: every changed model was rendered before and after and compared, with no visible difference. Graphics memory is unchanged.

## 0.3.1 (Dec 15, 2026)
- Every code file is now stamped with the version, so a phone that kept old files for up to 10 minutes loads the whole new build at once instead of a mix of old and new.

## 0.3.0 (Dec 15, 2026) Void Ace Weapons
- Overheating is gone: fire as long as you like.
- Guns now work the Void Ace way: fast glowing bolts from alternating arm cannons, aimed at the target's lead point. Up to one shot in five streaks just past a small target at range.
- Missile lock-on: keep an enemy under the reticle and a ring closes on it, then locks (red). Locked salvos home on it.
- Weapon crates: heavies, gunships, dropships, elites and the boss often drop a glowing crate. Walk over it for a new weapon or the next Mk (Mk I, II, III, up to 65 % stronger).
  - Guns: Pulse Laser, Rapid Blaster, Ion Cannon (stalls machines it hits), Mass Driver (heavy slugs that knock enemies back and break buildings).
  - Launchers: Missile Rack, Swarm Pod (24 mini rockets), Torpedo (one huge rocket that levels a block).
  - Shoulder turrets: Auto-Turret (fires at the nearest enemy), Point Defense (shoots down rockets and shells).
- The Coolant Loop upgrade is now the Autoloader: missiles reload 20 % faster.
- Wider camera: it sits higher and further back, showing about 1.5 times as much of the city.

## 0.2.0 (Dec 15, 2026) Mech Feel
- New STORM-7: our own heavy mech in hazard orange and gunmetal (Meshy), cut into eight rigid parts in Blender: pelvis, torso, thighs, shins and feet.
- It walks like a mech, driven by code instead of human animations. The legs steer like a tank: they turn at a capped rate and only walk the way they face, with a throttle-up and a short coast. Each foot plants on the street and stays put while the body passes over it, with a thump, dust and screen shake on every footfall. The hips drop and sway with the stride.
- The torso is a turret: it twists toward your aim up to 110° either side, recentres when you stop aiming, and drags the legs round when you aim past its arc. Weapons fire where the torso faces; shots and missile salvos kick it back.
- Shared heat: lasers, missiles and jump jets all build heat, and standing still vents faster. At 100 % the mech shuts down for 3 seconds.
- Stomp: walking onto raiders and tanks crushes them.
- Pick one of three upgrades between waves: Coolant Loop, Missile Racks, Armor Plating, Actuators, Focusing Lens or Jet Booster.
- The first enemies of each wave come in on the road nearest you, and far-off hunters march faster, so contact comes in about 4 seconds.
- The countdown between waves now reads "Next Wave In".

## 0.1.1 (Dec 15, 2026) Playtest Fixes
- The torso no longer spins. It's locked to the legs, and the whole mech turns toward your aim at a heavy, capped rate. Walking backwards plays the walk in reverse.
- Lasers fire straight ahead unless a target is in front of the guns.
- Missiles now wreck buildings: a salvo takes most of a building down (was barely a scratch).
- The city has a real edge: a ring of giant concrete barriers past the ring road, with checkpoint gates and flashing beacons on the roads the enemy uses. The camera can now follow you to the wall.
- Enemies come to you: most of each wave hunts your mech instead of chewing on the edge buildings, and they notice you from further away.
- Red arrows on the screen edge point to every enemy you can't see (orange for aircraft).

## 0.1.0 (Dec 14, 2026) Vertical Slice
- One city of 16 blocks in four wards (Old Quarter, Midtown, Riverside, Foundry), about 56 buildings that take damage, catch fire and collapse into rubble.
- Your mech, STORM-7: twin pulse lasers with heat, a 14-rocket homing missile salvo, artillery that walks twelve shells across a marked circle, and jump jets with a landing shockwave. The torso twists toward your aim.
- Enemies: raiders, strikers (rocket salvos), light and heavy tanks, gunships, dropships that drop raiders, elite walkers with a heavy beam, and the Warlord boss every fifth wave.
- Enemies attack the buildings as well as you. Wards you keep standing score at the end of each wave; buildings you knock down yourself cost points.
- Buildings between the camera and your mech fade so you never lose the fight.
- Twin-stick touch controls with three weapon buttons; mouse and keyboard on desktop. A radar, ward bars and a boss bar.
- Showcase demo mode, the studio shell, pause with music and sound toggles. Capped at 60 fps.
