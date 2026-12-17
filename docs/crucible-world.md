# The Crucible battlefield

The world is generated locally from the same source in the browser and on the match server. The seven landmark centers remain fixed. Map seed changes minor scenery and cover, structure density controls outer debris, asteroid density controls rock fields and landmark scale changes the dimensions of the main structures. Geometry changes rebuild the field, including its broken rocks. Use **Arena** in solo play to jump to the marked approaches. The default 10 km active radius keeps all seven regions accessible.

## Pilot's tour

| Region | Center in metres (X, Y, Z) | Route or opportunity |
| --- | --- | --- |
| Rift Heart | 0, 450, −450 | Pass through the opening in the broken gates. The central energy disk fades on approach. Gravity and pulse damage are independent simulation switches. |
| Graveyard | −2730, −470, 440 | Enter between the two banks of three engines and follow the illuminated tunnel through the wreck. Gaps in the hull provide side exits. |
| Shatterbelt | 2880, 680, 840 | Cut through the mineral arch or disappear into the surrounding rock field. Short orange veins mark breakable rocks. |
| Black Anchor | 2040, −850, −3420 | Follow the twin striped decks into the hangar. The gap between them opens into a vertical shaft. The **Anchor interior** shortcut places the ship inside. |
| Ghost Veil | −3000, 1300, −3500 | Fly between the broken hulls. Layered gas limits contrast, with optional sensor interference. |
| Crown | 550, 5040, −600 | Cross the open gap between the monoliths and use the broken orbits as cover. The central spire is solid. |
| Abyss | −1270, −5200, −110 | Navigate tilted tombs and sparse violet navigation strips near the dark anomaly. The distortion is visual. |

A smaller active sphere changes the engagement area. It does not scale the universe down with it. An approach outside the active sphere may immediately engage the return force. The center line from the default duel start to the opposing ship is intentionally unobstructed.

## Collision and map ownership

[World.js](../shared/World.js) builds compound structures from oriented boxes and separate asteroids from spheres. Each object receives a deterministic integer ID. The map hashes bounding volumes into 384 m cubic cells. The segment query walks bounded sections of long rays, checks each candidate only once and returns the earliest crossing. Hit data includes contact time, outward normal and a corrected center for recovery from inside a surface. The same query serves piloting, camera clearance, projectiles, visibility and steering. A zero-length query checks spawn clearance.

The F7 collision overlay shows the actual coarse volumes. Boxes grow by the swept radius, with conservative square corners. Asteroid silhouettes are approximate. Panel seams, small detached fragments, moving energy rings and mist are decorative. The larger armatures around the Rift and Black Anchor are static cover. A small rock breaks at 72 accumulated damage when destruction is enabled. Destruction removes it from future queries. Snapshot synchronization sends destroyed IDs instead of transmitting the full field.

## Rendering and precision

- [Environment.js](../src/arena/environment/Environment.js) owns the lights, rotating tracer bands, fragments, lightning, layered clouds and atmospheric animation. Geometry, instance buffers, materials and the shared noise texture are released on teardown. No external art files or persistent callbacks are involved.
- [Shipyard.js](../src/arena/environment/Shipyard.js) builds regional instancing batches from the collision layout. The draw-distance and detail controls affect cosmetic layers. Solid cover and the Veil's obscuration stay enabled across quality levels.
- [CosmicSky.js](../src/arena/environment/CosmicSky.js) calculates directional clouds, the gas giant, fractured planet, spiral and sun without placing them at gameplay distances. The sky writes no depth. A separate point field follows the camera with slight parallax. The Veil uses layered noise planes. The anomalies are procedural, view-facing energy surfaces with simulated lensing.
- The chase camera spans 0.6–40,000 m. The map stays centered, with double-precision JavaScript simulation and single-precision rendering. At 20 km a single-precision coordinate step is about 2 mm. This is small relative to an 11 m hull radius, so the simulation does not rebase its origin. Thin distant details can still shimmer at grazing angles.

Run `node tests/crucible-world.mjs` for deterministic layout, travel corridors, indexed collision comparisons against independent ray tests, rock destruction and resource disposal. Browser captures and hardware performance are separate checks.
