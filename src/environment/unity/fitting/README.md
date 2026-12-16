# GameBrain Live Garment Fitting for Unity

Open the extracted project in the Unity version in `ProjectSettings/ProjectVersion.txt` with the Built-in Render Pipeline. Unity Package Manager installs the pinned glTFast importer. Choose **GameBrain → Assemble or Open Live Garment**, then press Play. The scene lets you change the wind, rain, and view and pause the sampled body motion. Opening it again preserves the edited scene.

The project retains the exact original garment GLB and sampled body motion. GameBrain prepares editable CPU-readable copies of the garment surfaces while retaining their material links, texture coordinates, and colors. The fitting solves stretch, bending, and approximate contact at 120 Hz. Cloth self-collision is outside this preview's scope.

To integrate it into another scene, use the assembled fitting node and its referenced assets. Turn off **Drive From Controls** and call `LiveGarment.Advance` with world-space wind and gravity and the rain rate in millimetres per hour. The sampled proxy and garment should remain in the same fitting frame.

Use the extracted folder as the GameBrain Unity workspace for **Test then build**. Its Edit Mode tests check the imported garment and solver, and the included desktop recipe supports Windows and Linux x64. The receipt under `Assets/GameBrain/FittingData` records which Library fit and kit produced the scene. The built player also exposes those source credits.
