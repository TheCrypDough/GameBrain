# Edit the landscape in Blender

Extract this archive to its own folder. In a terminal in that folder run the Blender executable with the following arguments. Replace `blender` with its full path if necessary.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python private-scene.py --python build_landscape.py
```

Open `Landscape.blend` in Blender. Press Numpad 0 if the camera view is not already active. Use Space to play the timeline and F12 to render a frame. The script only works in a fresh background session. It refuses to replace an existing Landscape.blend. Keep your edits and use a separate folder for a new export.

- The 512 m stage uses metres. East is +X, north is +Y, up is +Z. Ground, water and vegetation can be edited separately.
- Without recorded shots the scene has one frame from the overview camera. To animate it, enable **Include camera shots** before downloading in Landscape.
- When included, each cut has its own camera in **Shots**. Timeline markers switch cameras. The first Studio frame maps to Blender frame 1. The 36 mm wide sensor and 16:9 frame preserve lens changes. You can move a marker or adjust keys in the Dope Sheet.
- With Snow flurries or Blizzard, select **Snowfall** and open Modifiers. Adjust **Flake size**, **Amount** or **Wind**. The Geometry Nodes graph uses the active camera and the shot clock, including cuts. The points follow wind and fall through a 44 m field around the camera. Press F12 to see the result in Cycles. Falling snow does not accumulate on the ground.
- The sun, sky and moving water surface are editable Blender approximations. Rain, atmospheric effects, moving foliage, game logic and Studio's screen effects are outside this build.
- `Landscape.glb` is the static model, `cameras.json` includes the sampled view and lighting, and `recipe.json` reopens in GameBrain. Opening just the GLB gives you the overview without animated shots.

The `private-scene.py` helper clears Blender's default file browser history before saving. Use only the scripts and files you exported yourself. The builder works locally and needs no online services.
