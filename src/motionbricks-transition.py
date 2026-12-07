"""Run a MotionBricks SOMA pose transition and save it as a centimeter BVH."""

import argparse
import hashlib
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation
import warp as wp

from motionbricks.io.bvh import load_bvh
from motionbricks.io.usd import load_skeleton_from_usd
from motionbricks.io.utils import SOMA_SKELETON_PRIM_PATH, get_asset_file
from motionbricks.model.contract import MODEL_POSES_PER_TOKEN, MODEL_SAMPLE_RATE
from motionbricks.model.soma.contract import SOMA_N1_FP16_ONNX_PATH
from motionbricks.model.soma.engine import MotionBricksSOMAEngine


MODEL_HASH = "6c9f78e23decbda8e1cfd1b0cc96980ea4b24b3ca2c808d03b058f48f82fc9ef"
RIG_HASH = "4ab93d78a0f1c06d3bcbedee5ceebb5d9d5b002fd0a88638e9399ed80b61871d"
POSE_DURATION = (MODEL_POSES_PER_TOKEN - 1) / MODEL_SAMPLE_RATE


def digest(path):
    with Path(path).open("rb") as buffer:
        return hashlib.file_digest(buffer, "sha256").hexdigest()


def sample_window(clip, skeleton, time, stream):
    source = clip.skeleton
    if source.joint_names[0] != "Root" or set(source.joint_names) != {"Root", *skeleton.joint_names}:
        raise ValueError("Select the full SOMA skeleton with its Root wrapper.")
    indexes = [source.joint_index(name) for name in skeleton.joint_names]
    for joint, index in enumerate(indexes):
        parent = skeleton.joint_parent(joint)
        if source.joint_parent(index) != (0 if parent == -1 else indexes[parent]):
            raise ValueError("The BVH hierarchy differs from the NVIDIA SOMA rig.")
    if time < -0.000001 or time + POSE_DURATION > clip.duration + 0.000001:
        raise ValueError("The selected pose window extends outside the clip.")

    sampled = wp.empty((MODEL_POSES_PER_TOKEN, source.num_joints), dtype=wp.transform)
    for index in range(MODEL_POSES_PER_TOKEN):
        clip.sample(max(0, time) + index / MODEL_SAMPLE_RATE, sampled[index], stream=stream)
    wp.synchronize_stream(stream)
    poses = sampled.numpy()
    local = poses[:, indexes].copy()
    # MotionBricks models Hips as the root. Fold in the wrapper's motion
    # before passing the same world-space Hips pose to the model.
    root_rotation = Rotation.from_quat(poses[:, 0, 3:])
    local[:, 0, :3] = root_rotation.apply(local[:, 0, :3]) + poses[:, 0, :3]
    local[:, 0, 3:] = (root_rotation * Rotation.from_quat(local[:, 0, 3:])).as_quat()
    return wp.array(local, dtype=wp.transform, device=sampled.device)


def write_bvh(path, skeleton, poses):
    if not np.isfinite(poses).all():
        raise ValueError("MotionBricks returned an invalid joint transform.")
    offsets = skeleton.reference_local_transforms.numpy()[:, :3] * 100
    children = [[] for _ in skeleton.joint_names]
    for joint in range(1, skeleton.num_joints):
        children[skeleton.joint_parent(joint)].append(joint)

    channels = "CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation"
    lines = ["HIERARCHY", "ROOT Root", "{", "  OFFSET 0 0 0", "  " + channels]
    order = []

    def joint_lines(index, indent):
        order.append(index)
        offset = " ".join(f"{value:.8f}" for value in offsets[index])
        lines.extend((f"{indent}JOINT {skeleton.joint_names[index]}", indent + "{",
                      f"{indent}  OFFSET {offset}", f"{indent}  {channels}"))
        for child in children[index]:
            joint_lines(child, indent + "  ")
        if not children[index]:
            lines.extend((indent + "  End Site", indent + "  {", indent + "    OFFSET 0 1 0", indent + "  }"))
        lines.append(indent + "}")

    joint_lines(0, "  ")
    lines.extend(("}", "MOTION", f"Frames: {len(poses)}", f"Frame Time: {1 / MODEL_SAMPLE_RATE:.12f}"))
    ordered = poses[:, order]
    angles = Rotation.from_quat(ordered[:, :, 3:].reshape(-1, 4)).as_euler("ZYX", degrees=True, suppress_warnings=True)
    samples = np.concatenate((ordered[:, :, :3] * 100, angles.reshape(len(poses), -1, 3)), axis=2)
    with Path(path).open("x", encoding="utf-8", newline="\n") as stream:
        stream.write("\n".join(lines) + "\n")
        for row in samples.reshape(len(poses), -1):
            stream.write("0 0 0 0 0 0 " + " ".join(f"{value:.8f}" for value in row) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--start")
    parser.add_argument("--target")
    parser.add_argument("--start-seconds", type=float)
    parser.add_argument("--target-seconds", type=float)
    parser.add_argument("--cache")
    parser.add_argument("--output")
    args = parser.parse_args()
    rig_path = get_asset_file("human", "soma_base_skel_minimal_no_root.usd")
    if Path(SOMA_N1_FP16_ONNX_PATH).stat().st_size != 380_327_058 or Path(rig_path).stat().st_size != 2_036_435:
        raise ValueError("Install the official MotionBricks SOMA N1 FP16 and rig assets.")
    if not args.cache:
        parser.error("--cache is required")
    wp.config.kernel_cache_dir = str(Path(args.cache) / "warp")
    wp.init()
    wp.set_device("cuda:0")
    if args.check:
        print("GameBrain MotionBricks SOMA N1 FP16")
        return
    if digest(SOMA_N1_FP16_ONNX_PATH) != MODEL_HASH or digest(rig_path) != RIG_HASH:
        raise ValueError("Expected the verified NVIDIA SOMA N1 FP16 model and rig.")
    with MotionBricksSOMAEngine(SOMA_N1_FP16_ONNX_PATH, cache_dir=args.cache) as engine, wp.ScopedStream(engine.stream):
        skeleton = load_skeleton_from_usd(rig_path, SOMA_SKELETON_PRIM_PATH)
        start = load_bvh(args.start)
        target = start if args.target == args.start else load_bvh(args.target)
        start_poses = sample_window(start, skeleton, args.start_seconds - POSE_DURATION, engine.stream)
        target_poses = sample_window(target, skeleton, args.target_seconds, engine.stream)
        context = engine.create_input(skeleton)
        goal = engine.create_input(skeleton)
        output = engine.create_output(skeleton)
        context.update_from_poses(start_poses, stream=engine.stream)
        goal.update_from_poses(target_poses, stream=engine.stream)
        engine.generate_animation(context, goal, output)
        engine.synchronize()
        poses = output.poses[:output.num_frames].numpy()
    write_bvh(args.output, skeleton, poses)


if __name__ == "__main__":
    main()
