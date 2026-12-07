import math
import sys
from pathlib import Path

import bpy


source, target, frame_count, joint_count, frame_time = sys.argv[sys.argv.index('--') + 1:]
frames = int(frame_count)
joints = int(joint_count)
seconds = float(frame_time)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'SOMA Motion'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'METERS'
scene.render.fps = round(1 / seconds)
scene.render.fps_base = scene.render.fps * seconds
scene.frame_start = 1
scene.frame_end = frames

result = bpy.ops.import_anim.bvh(filepath=str(Path(source)), target='ARMATURE', global_scale=0.01,
                                frame_start=1, use_fps_scale=False, update_scene_fps=False,
                                update_scene_duration=False, rotate_mode='NATIVE', axis_forward='Z', axis_up='Y')
armatures = [obj for obj in scene.objects if obj.type == 'ARMATURE']
if 'FINISHED' not in result or len(armatures) != 1:
    raise ValueError('Blender did not import the BVH as one armature')
armature = armatures[0]
action = armature.animation_data.action if armature.animation_data else None
if len(armature.data.bones) != joints or not action or 'Hips' not in armature.pose.bones:
    raise ValueError('The imported armature did not preserve the motion hierarchy')
if frames > 1 and any(not math.isclose(actual, expected, abs_tol=0.001)
                      for actual, expected in zip(action.frame_range, (1, frames))):
    raise ValueError('The imported action did not preserve its sample range')

armature.name = 'SOMA Armature'
armature.show_in_front = True
action.name = 'SOMA Motion'
action.use_fake_user = True
scene['BVH frame time (s)'] = seconds
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(Path(target)), compress=False)
print('GameBrain Blender version: ' + bpy.app.version_string, flush=True)
