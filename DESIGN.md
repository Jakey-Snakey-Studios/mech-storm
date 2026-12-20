# Mech Storm Rework: Horde Plus Destruction

Draft for Jacob's sign-off, Dec 20, 2026. Nothing below is built yet.

## The Pitch
You are one giant mech against a swarm that keeps growing, in a city you turn into a weapon. Every run you build a different STORM-7 out of weapons and systems, and you knock buildings onto the enemy to survive.

## Pillars
1. **Be The Storm.** Dozens of enemies on screen, mowed down in handfuls. Power grows faster than the threat until the last waves.
2. **The City Is Your Arsenal.** Wrecking buildings is the strongest thing you can do, not a penalty.
3. **A New Build Every Run.** Frequent three-card picks that stack into combos and evolve.
4. **Built For PC.** Made for the RTX laptop and desktop browsers, played with mouse and keys or a controller. The game reads the GPU: NVIDIA, AMD or Apple gets Full quality (320 aliens, alien shadows, 4096 shadow map, more particles); Intel integrated graphics or touch devices get Lite (120 aliens, no alien shadows, 1024 shadow map, fewer particles, lower resolution). `?tier=full` or `?tier=lite` forces one. You can always see your mech, what is hitting you and what to pick.

## The Run
- **About 15 minutes, 20 waves.** Waves start at 20 s and grow by 5 s per wave to 60 s (Brotato's ramp). Survive all 20 to win; the run ends when STORM-7 is destroyed.
- **Big moments.** The Warlord at wave 10 drops an evolution chest. Elite or horde waves at about 11 and 17. A final boss at wave 20.
- **Four districts.** Every 5 waves the fight moves to the next district (Old Quarter, Midtown, Riverside, Foundry), so there are fresh buildings to wreck. This replaces defending the wards.

## Combat
- **Same controls.** Left stick walks, right stick turns the torso. Guns fire on their own at whatever the torso faces, with aim assist on touch and controller. Four action buttons stay: Missiles, Artillery, Jump Slam, plus a new **Shoulder Charge**.
- **Three enemy tiers.**
  - Swarm: new small, cheap units (drones, buggies or infantry), one or two hits each, walking straight at you.
  - Line: today's raiders, strikers, tanks and gunships.
  - Heavies: elites, dropships and the Warlord.
- **Density targets.** About 50 on screen by wave 5, 150 mid-run, 300 or more late, proven on the RTX at 60 fps.

## Destruction As A Weapon
- **Topple.** A building that collapses falls away from the hit and crushes everything in its footprint. The Shoulder Charge knocks small buildings straight over.
- **Rubble.** Collapse leaves a rubble field for a few seconds that slows and grinds enemies walking through it.
- **Scrap.** Fallen buildings and dead enemies drop scrap, which is your XP. Wrecking pays you, so the old Collateral score goes.
- **Overdrive.** Crushing enemies with buildings fills a meter. When it's full you get a short burst of super speed and damage.
- **Build hooks.** Upgrades like Demolition Rounds (guns hit buildings harder), Aftershock (Jump Slam topples nearby buildings) and Shrapnel (a collapse sprays debris at enemies).

## Upgrades
- **Level-ups.** Scrap fills a level bar. Each level pauses for three cards, roughly every 20 to 30 seconds early in a run, slowing later. A few rerolls per run.
- **Slots.** 4 weapons and 4 systems, kept below the usual survivors-like 6 so the screen stays readable. Each card is up to Mk V.
- **Evolutions.** A Mk V weapon plus its matching system evolves when you open a chest from a boss or elite. That gives two-step combos to chase.
- **What becomes of today's systems.** Today's Void Ace weapons (bolts, lock-on, turrets) become weapon cards. Weapon crates and Mk levels are folded into the cards and chests.

## What We Keep, Change And Cut
- **Keep:** STORM-7 and its walk, the city and building collapse, the enemy mechs, controller and touch support, the HUD style, the music and sound.
- **Change:** waves become a 20-wave run, guns auto-fire, buildings become weapons and XP.
- **Cut:** the wards and "City Held", the Collateral score, separate weapon crates.

## Build Order
Each step ends with a bot capture in the Visual Editor and Jacob's play on PC before the next starts.
1. **Swarm test.** One swarm unit that spawns in bulk using shared (instanced) models, plus auto-fire, scrap and level-up cards. Prove 100 or more enemies at 60 fps on the Device Bench.
2. **Destruction weapon.** Topple and crush, rubble, Shoulder Charge, Overdrive.
3. **Build content.** 8 weapons, 8 systems, 4 evolutions.
4. **The full run.** 20 waves, districts, bosses, a win screen.
5. **Polish.** Only once the above is finished.

## Jacob's Answers (Dec 20, 2026)
1. Wards: cut completely.
2. Run length: "let's see". Start at about 15 minutes and tune it from play.
3. Swarm: alien infantry.
4. Target device: not the iPad mini 6, aim higher. PC first (RTX laptop, desktop browsers, mouse and keys or controller); a lighter touch mode later, if at all.

Sources: Brotato wave and shop wiki, Vampire Survivors design analyses, Halls of Torment reviews, EDF 6 reviews, Red Faction Guerrilla and Brigador destruction design write-ups, Teardown's design talk. No existing mech or kaiju survivors-like makes destruction a weapon, so that's our opening.
