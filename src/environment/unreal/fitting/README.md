# GameBrain Live Garment Fitting for Unreal

Open the source project with the Unreal version recorded in `gamebrain-unreal.json`. Build `GameBrainFittingEditor` and run `py AssemblePinnedGameBrainFitting.py` in the Unreal Output Log. The operation creates `/Game/GameBrain/LiveGarment`; opening it again preserves the saved map. Press Play to run the sampled body and live cloth.

Use **1 / 2** to decrease or increase wind, **3 / 4** for rain, and **Q / E** to inspect the garment from either side. **Space** pauses body motion, **P** hides the proxy, **R** resets the fitting and **C** opens the source credits.

The original textured GLB is retained under `Build/GameBrain/Input`. Assembly imports a temporary view with the garment hierarchy flattened into the shared fitting coordinates. The saved map keeps the original imported material links, UVs, vertex colors, and triangle sections by binding their vertices to the fitter. The player solves stretch, bending, and approximate body contact at 120 Hz. Cloth self-collision is open.

To drive the assembled actor in another map, turn off **Preview Controls** and call `AdvanceFitting` with world-space wind and gravity in metres per second and metres per second squared, plus the rain rate in millimetres per hour. Keep `Content/GameBrainData` available to the player through its packaging settings. The GameBrain Unreal worker assembles and saves the scene in its reviewed workspace before cooking the Windows or Linux player.
