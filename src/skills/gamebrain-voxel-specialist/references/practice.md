# Edit a voxel at a four-chunk corner

A player removes one cube where four sections meet. A sliver of old geometry remains from one viewing direction. Make a repeatable case for the mesh builder.

1. Record the world coordinate and local owner. List every neighboring face touched by the edit. Rebuild the owner and only sections whose boundary data changed. Compare collision with visible faces.
2. Restore the cube, unload the area and approach from the opposite direction. Check for holes, duplicate faces and phantom collisions. Verify that untouched sections kept their contents.
