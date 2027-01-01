import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector


source, target = (Path(path) for path in sys.argv[sys.argv.index('--') + 1:])
tracking = json.loads(source.read_text(encoding='utf-8'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Earth Studio Camera'
scene.render.resolution_x = tracking['width']
scene.render.resolution_y = tracking['height']
scene.render.resolution_percentage = 100
scene.render.fps = tracking['frameRate']
scene.frame_start = 1
scene.frame_end = tracking['numFrames']
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'METERS'

origin = tracking['origin']
axes = Matrix(tracking['axes'])
scene['Earth Studio ECEF origin (m)'] = origin
scene['Earth Studio axes'] = tracking['system']
if tracking.get('landmark'):
    scene['Earth Studio origin marker'] = tracking['landmark']
rotation_basis = Matrix.Identity(3) if tracking['system'] == 'enu' else axes
for label, direction in zip(('east', 'north', 'up'), tracking['axes']):
    scene[f'Earth Studio {label} axis'] = direction


def local_position(ecef):
    # Subtract with double precision before handing positions to Blender's floats.
    return axes @ Vector([position - zero for position, zero in zip(ecef, origin)])


camera_basis = Matrix.Diagonal((1.0, -1.0, -1.0))
lens = bpy.data.cameras.new('Earth Studio Lens')
lens.sensor_fit = 'VERTICAL'
lens.sensor_height = tracking['sensorHeight']
lens.clip_start = 0.1
extent = max(math.dist(origin, entry['position']) for entry in tracking['frames'] + tracking['markers'])
lens.clip_end = max(1000, 3 * extent)
camera = bpy.data.objects.new('Earth Studio Camera', lens)
scene.collection.objects.link(camera)
scene.camera = camera
camera.rotation_mode = 'QUATERNION'

previous = None
for frame_number, frame in enumerate(tracking['frames'], start=1):
    camera.location = local_position(frame['position'])
    roll_x, roll_y, roll_z = (math.radians(angle) for angle in frame['rotation'])
    rotation = (
        Quaternion((1, 0, 0), roll_x) @ Quaternion((0, 1, 0), roll_y) @ Quaternion((0, 0, 1), roll_z)
    ).to_matrix()
    # Earth Studio's camera looks down +Z with +Y down. Blender uses -Z and +Y up.
    orientation = (rotation_basis @ rotation @ camera_basis).to_quaternion()
    if previous is not None and previous.dot(orientation) < 0:
        orientation.negate()
    camera.rotation_quaternion = orientation
    previous = orientation.copy()
    focal_length = lens.sensor_height / (2 * math.tan(math.radians(frame['fov']) / 2))
    lens.lens = focal_length
    if not math.isclose(lens.lens, focal_length, rel_tol=1e-6):
        raise ValueError('Field of view exceeds the Blender lens range')
    camera.keyframe_insert('location', frame=frame_number)
    camera.keyframe_insert('rotation_quaternion', frame=frame_number)
    lens.keyframe_insert('lens', frame=frame_number)

markers = bpy.data.collections.new('Earth Studio Track Points')
scene.collection.children.link(markers)
for marker in tracking['markers']:
    point = bpy.data.objects.new(marker['name'], None)
    point.location = local_position(marker['position'])
    point['Earth Studio name'] = marker['name']
    point.empty_display_size = 5
    point.show_name = True
    markers.objects.link(point)

scene.frame_set(scene.frame_start)
bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=False)
print('GameBrain Blender version: ' + bpy.app.version_string, flush=True)
