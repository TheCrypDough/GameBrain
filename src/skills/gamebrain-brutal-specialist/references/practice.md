# Trace one frame through BRUTAL

Identify the actual C# entry point, .NET runtime and graphics backend. Assign one frame ID to the update, a known visible draw, its submission and presentation.

1. If the update marker never changes, trace the run loop before touching graphics. If it changes without a submitted draw, inspect command construction.
2. If the draw is submitted, check its target, viewport and presentation result. An empty image alone cannot locate the failure.
