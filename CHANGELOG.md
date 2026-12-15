# Mech Storm Changelog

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
