# GameBrain Live Garment Fitting for Godot

Open `project.godot` in Godot 4.7.2 and run `fitting.tscn`. Adjust the wind and rain or pause the sample body motion. The project contains the source credits and hashes in `fitting-build.json`. It imports the original textured garment GLB and uses `fitting.json` and `body-motion.bin` for the body proxy and live solver.

Use `live-cloth.gd`, `fitting-body.gd`, and `fitting-surface.gd` to integrate the fitting into another Godot scene. `fitting-view.gd` shows how to supply world wind and gravity and apply the resulting vertices. Keep the garment and body in the shared fitting coordinate system or transform game forces and the output together. The body replays the saved samples with a forward and reverse loop. Cloth contact approximates the proxy surface. The mesh solver handles the attachments, stretch, and bend.

The Windows Desktop and Linux Desktop presets require export templates for the editor. The GameBrain worker can run the included smoke script and check for the startup marker from the packaged scene.
