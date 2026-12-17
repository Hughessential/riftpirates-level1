# The Crucible simulation and tuning

The authoritative game state lives in `shared/Simulation.js`. A solo arena and a WebSocket room use the same fixed 60 Hz step, spatial queries, steering and combat. The only Three.js types in these modules are math primitives. There are no scene objects, save writes, DOM events, wall-clock inputs or campaign upgrades in the simulation.

## Flight and scale

The arena normalizes each imported hull to a 22 m maximum dimension and uses an 11 m collision sphere. It uses its own meter scale. Local forward is −Z, up is +Y and starboard is +X. Each tick applies yaw, pitch and roll about local axes and normalizes the quaternion. There is no horizon correction. Braking is independent of assist. A dodge costs 22% of the tank, kicks the ship sideways and rolls through a complete revolution. Rolling evades direct weapon hits and breaks tracking. Obstacles remain solid.

- **Arcade** pursues a target velocity and stabilizes when thrust stops.
- **Hybrid** reduces stabilizer authority and carries momentum through changes of direction.
- **Inertial** integrates thrust in world space after rotating the local inputs. A pilot can turn around and shoot backwards relative to travel. The brake still works.
- **Flight** edits common handling, stabilizers and boost. **Classes** edits per-class multipliers for every ship using that class. **Combat** sets the common damage and survival rules. Changing maximum hull or shield preserves the current fraction when the old maximum was positive. Existing shots retain their launch data.

A stock Cruiser cruises at 240 m/s and boosts to 648 m/s. A Node simulation from rest with unlimited boost and collisions off crossed 3 km in 4.87 s under Arcade assist. A full 20 km would take at least 30.9 s at constant boost or 83.3 s at cruise, before the boundary and obstacles. The default opening lane is 2.4 km. A stationary pilot taking no action against the default Pilot bot with seed 773 took the first hit at 5.6 s in a fixed-step simulation. A human immediately firing down that lane can engage sooner.

**Arena** defines a spherical maximum and a smaller active radius. The smaller value wins. Outward travel slows over the last tenth of the radius. Outside the shell a corrective force applies, with no hard teleport. Reducing the active radius during play can temporarily leave ships outside it. **Recover ship** places the pilot back inside. Rift gravity, periodic pulse damage and reduced sensor range inside the Ghost Veil are independent experiments, all off initially. The pulse affects ships within 1,200 m every twelve seconds. Rebuilding the seeded map resets broken rocks.

## Combat

| Weapon | Base speed | Base range | Base behavior |
| --- | --- | --- | --- |
| Ballistic | 1,550 m/s | 2,900 m | Rapid single bolts with slight dispersion |
| Plasma | 850 m/s | 2,400 m | Large, slower explosive rounds |
| Beam | Instant | 1,250 m | Repeated hits along the current nose direction |
| Scatter | 1,150 m/s | 800 m | Nine pellets per volley |
| Railgun | Instant | 6,500 m | Narrow high-damage strike with a long cooldown |
| Missile | 730 m/s | 4,100 m | Guided with a full lock, otherwise unguided |

Each slot has its own cooldown. Radar target selection and missile acquisition are separate. Keep the target in the forward cone with a clear line of sight to complete lock. Cover or a roll breaks missile guidance. Shots follow the ship's local forward axis. [Predictive lead](crucible-targeting.md) uses the weapon speed, lifetime, reachable range and cover. It defaults to constant velocity. Optional acceleration estimation is bounded. Neither model can anticipate new maneuvers. Solo velocity inheritance affects both prediction and launch. Sweeps use moving spheres for ship contacts and a spatial hash for environmental cover. Blast propagation checks line of sight. The collision switch controls hull impacts, while projectiles still respect cover. Armor mitigates hull damage after shield absorption. The first shot cancels spawn protection.

**Training** turns AI pilots into stationary or drifting targets. Set training drift and damage under **Opponents**. DPS is damage dealt over the last two seconds divided by two. Accuracy counts individual projectiles, beam ticks and hitscan shots. A splash damaging several ships counts as one hit. **Stress** raises the solo capacity to 24 ships and enables an optional infinite-boost override for bots. The projectile pool caps at 512, after which excess launches are skipped. Short-lived events are bounded to 192 entries. Training, stress and free flight have no automatic winner. Duel and free-for-all count individual kills. Team Deathmatch counts enemy kills per team. Equal scores at timeout are a draw.

After destruction, the ship can observe its attacker before respawning. Candidate respawns favor separation from visible enemies, nearby teammates, open exits and distance from recent deaths. The search is bounded and cannot guarantee safety under arbitrary extreme settings. Restarting clears projectiles, scores, timers, structural damage and the seeded match random sequence.

## Bots and builds

Bots steer through the ordinary flight and fire controls. Difficulty controls reaction interval, detection range, missile response, aim noise, lead quality and approach. Personality changes desired combat distance, flanking, retreat or patrol behavior. Bots search near their last sighting after losing line of sight. Steering probes test alternate corridors and prefer occluded destinations during shield recovery. Local avoidance is heuristic. There is no global path planner for complex interiors, so a bot can lose a chase or collide with a moving obstruction. Use **Diagnostics** to visualize collision volumes and destinations.

Visual hull, class, weapon slots and build are independent. Presets compose multiplicative changes after class tuning. The **Custom** build adapts the numeric effects of Hypertrigger, Dreadnought Hull, Bulwark Capacitor, Rail Accelerator, Hotshot Reactor, Vector Thrusters and Afterburner. Adjust ranks under **Custom**. They apply immediately and stack without activation buttons. There is no shop, pickup healing, campaign rank synchronization or automatic card import. Campaign scrap, heat, boss weak points, constrained formations, additional weapon procs and timed card synergies have no arena binding. Unsupported campaign effects stay dormant.

## Verification and extension

Run `node tests/crucible-simulation.mjs` and `node tests/crucible-world.mjs` for headless fixed-step and spatial tests. The snapshot is a presentation and prediction payload. It omits bot cognition, the RNG stream, impact history and server-only projectile properties. It is unsuitable for checkpoint restoration. To add gameplay, define bounded settings in `shared/Config.js`, apply them in the corresponding shared module, validate multiplayer policy and extend the deterministic tests. Future objectives can use the match timer and scoring boundary in `Simulation.checkWinner`.

With Vite running, `npm run test:arena:perf` measures real animation-frame intervals in headless Chrome. It writes `shots/crucible/performance-software.json` by default and `shots/crucible/performance.json` when hardware acceleration is requested. The report includes browser, renderer, CSS and actual backing resolution, timing, frame percentiles, WebGL calls, triangles, peak activity and repeated entry/exit memory counts. Default sampling uses Low at a 960×540 CSS viewport with five warm-up frames and twenty measured frames per scene. The dense load uses sixteen ships with faster fire. Maximum effects adds groups of eight synthetic destruction events through the ordinary particle system. A real network duel is sampled separately by `npm run test:arena:network`.

For longer 1080p profiling, request hardware acceleration and check the reported renderer and backing dimensions before drawing conclusions.

```sh
ARENA_GPU=1 ARENA_WIDTH=1920 ARENA_HEIGHT=1080 ARENA_QUALITY=High ARENA_WARMUP=60 ARENA_FRAMES=240 npm run test:arena:perf
```

`ARENA_GPU=1` requests GPU acceleration and selects the Metal backend on macOS. Headless Chrome can still choose software rendering. Frame intervals include presentation, scheduling and frame pacing. They are not GPU timer queries. Short samples establish broad differences only.
