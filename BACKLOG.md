# Mech Storm Backlog

Target device (Jacob, Dec 20, 2026): **PC first.** Build, tune and sign off on the RTX laptop in a desktop browser (1920x1080, mouse and keyboard, controller where the game has one, 60 fps cap). The iPad mini is no longer the target or the release gate: keep touch play working where it exists, but never trade PC quality for it. Only Scrap Dome stays iPad mini first.

Stage: Vertical Slice (0.1.0, Dec 14, 2026).

## P1 (Fix Now)
- [x] PC-first pass: Full/Lite graphics tiers, touchscreen laptops play as PCs (mouse aim, no touch sticks), HUD scales above 1080p, checked at 1920x1080 and 2560x1440 (0.7.0, branch rework/horde)
- [x] Review 1 fixes: threat arrows off the HUD, wave cleared too early, slow start (0.6.2)
- [x] Enemies fired at you from off screen: they now hold fire on you until on screen (0.6.3)
- [ ] Wave goals every third wave (save a landmark, stop a dropship landing, escort a convoy)
- [ ] Shoulder-charge through small buildings
- [x] Enemy walkers on the rigid-part walker: our own Raider, Striker, Elite and Warlord (0.4.0)
- [ ] Arm recoil for STORM-7: cut its arms off the torso so each cannon kicks (enemy mechs have it since 0.4.0)
- [ ] Jacob's first PC pass on the RTX laptop (mouse and keys, then controller): feel, aim assist, readability, frame rate. Touch is a check, not the gate
- [ ] Lite tier check on the Intel UHD (forced `?tier=lite` runs clean on the RTX; not yet run on the Intel chip itself)

## P2 (Next)
- [ ] Better player mech model (Sketchfab "Medium Mech Striker", 41 animations) once a Sketchfab key is set
- [ ] More enemy mech variety: more of our own (tools/mechcut, about 30 Meshy credits each)
- [x] Destruction mode: buildings that crumble in chunks when mechs smash through (Jacob liked this in the Godzilla game) (0.5.0)
- [ ] Between-wave upgrades (more missiles, faster lasers, armour)
- [ ] Civilian traffic and props to smash in the streets
- [ ] Home-screen icon art (0.1.0 uses a gameplay crop)

## Done
- [x] Controller support: twin-stick play, triggers and bumpers for weapons, D-pad upgrade pick, every menu on the pad (0.6.0). Still to do: a real-pad check by Jacob
- [x] Remove overheat; Void Ace weapons (bolts, lock-on, crates, Mk levels, turrets); wider camera (0.3.0)
- [x] Mech feel rebuild: own STORM-7, tank legs, turret torso, planted feet, shared heat and shutdown, stomp, upgrades, faster first contact (0.2.0)
- [x] Playtest fixes: torso spin, missile damage to buildings, city edge, enemies off screen (0.1.1)
- [x] Vertical slice: city, wards, destruction, four weapons, eight enemy types, waves, HUD, touch (0.1.0)
