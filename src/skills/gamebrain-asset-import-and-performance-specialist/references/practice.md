# Explain why a small download occupies more memory

A compact boat file expands into many materials on import. Measure the delivered boat in an otherwise empty scene. Keep camera, lights and resolution constant.

1. Record source size, then resident geometry, decoded textures, mip levels and collision shapes after loading. Count render submissions separately from mesh parts. Save an empty-scene reading.
2. On a copy combine one compatible set of materials. Compare the new draw count with visual quality and memory after unloading and revisiting. Leave the acceptance threshold with the project budget.
