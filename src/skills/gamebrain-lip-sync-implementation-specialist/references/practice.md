# Isolate a lip seal broken by a smile

An approved mouth closure survives on the timeline until the character smiles. The exported jaw opens too far for one frame. Keep the approved speech clock in place.

1. At the faulty frame and its neighbors record jaw transform, lip blend weights, smile influence and final vertex gap. Export the mouth controls in isolation, then add the cheek and corner controls one at a time.
2. If the editor and export first differ at resampling, compare a bake with the same sample times. If weights agree while the gap differs, inspect deformation order and mapping on the delivered rig.
