import math

import bpy
from mathutils import Matrix


def rest_orientation(rig, bone):
    return (rig.matrix_world @ bone.bone.matrix_local).to_quaternion()


def bake_soma_motion(scene, objects, motion, source_path):
    target = next((obj for obj in objects if obj.name == motion['armature'] and obj.type == 'ARMATURE'), None)
    if target is None:
        raise ValueError('Choose a named armature inside the selected collection.')
    if target.constraints or any(bone.constraints for bone in target.pose.bones) or (
        target.animation_data and target.animation_data.drivers
    ):
        raise ValueError('Use a deformation armature without active constraints or drivers for this bake.')
    if not any(obj.type == 'MESH' and any(modifier.type == 'ARMATURE' and modifier.object == target and modifier.show_render
                                          for modifier in obj.modifiers) for obj in objects):
        raise ValueError('Include a mesh skinned to the target armature in the selected collection.')
    if any(obj != target and obj.animation_data and (obj.animation_data.action or obj.animation_data.nla_tracks)
           for obj in objects):
        raise ValueError('Keep unrelated animated objects outside the selected motion export collection.')

    scale = target.matrix_world.to_scale()
    if target.matrix_world.to_3x3().determinant() <= 0 or min(scale) < 0.0001 or (
        max(scale) - min(scale) > max(scale) * 0.0001
    ):
        raise ValueError('Use a target armature with a positive, uniform world scale.')

    with bpy.data.libraries.load(str(source_path), link=False) as (available, imported):
        if 'SOMA Armature' not in available.objects:
            raise ValueError('The pinned motion file no longer contains its SOMA armature.')
        imported.objects = ['SOMA Armature']
    source = imported.objects[0]
    if source is None or source.type != 'ARMATURE' or not source.animation_data or not source.animation_data.action:
        raise ValueError('The pinned SOMA armature has no action to bake.')
    scene.collection.objects.link(source)
    bpy.context.view_layer.update()
    frames = motion['source']['frames']
    seconds = motion['source']['frameTime']
    if not all(math.isclose(actual, wanted, abs_tol=0.001) for actual, wanted in
               zip(source.animation_data.action.frame_range, (1, frames))):
        raise ValueError('The imported motion no longer matches the reviewed frame range.')

    mapping = []
    for source_name, target_name in motion['mapping']:
        src = source.pose.bones.get(source_name)
        dst = target.pose.bones.get(target_name)
        if src is None or dst is None:
            raise ValueError(f'Bone map refers to a missing bone: {source_name} = {target_name}')
        if dst.parent and not dst.bone.use_inherit_rotation:
            raise ValueError(f'The mapped target bone must inherit parent rotation: {target_name}')
        basis = rest_orientation(target, dst).inverted() @ rest_orientation(source, src)
        mapping.append((src, dst, basis, basis.inverted()))
    if not any(dst.bone.use_deform for _, dst, _, _ in mapping):
        raise ValueError('Map at least one deform bone on the target rig.')

    travel = motion.get('travel')
    if travel:
        travel_source = source.pose.bones.get(travel['sourceRoot'])
        travel_target = target.pose.bones.get(travel['targetRoot'])
        if travel_source is None or travel_target is None or travel_target.parent:
            raise ValueError('Choose an existing source travel bone and a parentless target root bone.')
        travel_basis = target.matrix_world
        if travel_target.bone.use_local_location:
            travel_basis = travel_basis @ travel_target.bone.matrix_local
        travel_axes = travel_basis.to_3x3().inverted()

    target.animation_data_clear()
    for bone in target.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    for _, destination, _, _ in mapping:
        destination.rotation_mode = 'QUATERNION'

    scene.frame_start = 1
    scene.frame_end = frames
    scene.render.fps = round(1 / seconds)
    scene.render.fps_base = scene.render.fps * seconds
    previous = {}
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
        for src, dst, basis, inverse in mapping:
            rotation = basis @ src.matrix_basis.to_quaternion() @ inverse
            if dst.name in previous and rotation.dot(previous[dst.name]) < 0:
                rotation.negate()
            dst.rotation_quaternion = rotation
            dst.keyframe_insert('rotation_quaternion', frame=frame, group=dst.name)
            previous[dst.name] = rotation.copy()
        if travel:
            point = source.matrix_world @ travel_source.matrix.translation
            if frame == 1:
                start = point.copy()
            travel_target.location = travel_axes @ ((point - start) * travel['scale'])
            travel_target.keyframe_insert('location', frame=frame, group=travel_target.name)

    action = target.animation_data.action
    action.name = 'Retargeted Motion'
    bpy.data.objects.remove(source, do_unlink=True)
    scene.frame_set(1)
    return {'name': action.name, 'armature': target.name, 'frames': frames, 'mappedBones': len(mapping)}
