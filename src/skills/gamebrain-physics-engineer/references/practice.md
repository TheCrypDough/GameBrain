# Watch the solver and the picture separately

A marble moves 8 centimetres between samples beside a plate 2 centimetres thick. Two captured pictures show it above and then below the plate.

1. Log the marble’s swept path, mask and contact events at each physics tick. Run the same release at two display rates with integration unchanged. Compare the displayed pose with the physics history.
2. If the simulation crossed without contact, verify the collision shapes and test a smaller step or swept contact separately. If physics rebounded but the display crossed, trace the render pose and interpolation.
