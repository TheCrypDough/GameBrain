"""Read numbered stills inside a new private work directory. Discard EXIF before matching."""

import json
import math
from pathlib import Path
import struct
import sys
import warnings

import numpy as np
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 24_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
images = Path("source/images")
points_file = Path("points.dat")
cloud_type = np.dtype([("xyz", "<f4", (3,)), ("rgb", "u1", (3,))])


def prepare(indices):
    images.mkdir(parents=True)
    size = None
    for index in indices:
        try:
            with Image.open(Path("input") / str(index), formats=["JPEG", "PNG", "WEBP"]) as photo:
                # Drone JPEGs may contain a second MPF thumbnail. Use only the primary still.
                if ((photo.format != "MPO" and getattr(photo, "n_frames", 1) != 1) or min(photo.size) < 128 or
                        max(photo.size) > 3 * min(photo.size) or photo.width * photo.height > Image.MAX_IMAGE_PIXELS):
                    sys.exit(3)
                frame = ImageOps.exif_transpose(photo).convert("RGB")
                frame.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        except Exception:
            sys.exit(3)
        if size and frame.size != size:
            sys.exit(4)
        size = frame.size
        frame.info.clear()
        frame.save(images / f"{index:03d}.png", format="PNG")
    return size


def unit(v):
    length = np.linalg.norm(v)
    if not np.isfinite(length) or length < 1e-5:
        sys.exit(7)
    return v / length


def normalize(rec, views, options):
    """Use the camera ups to estimate level. A measured baseline can set scale, never geography."""
    import pycolmap as c

    centers = np.array([v.projection_center() for v in views])
    rotations = np.array([v.cam_from_world().rotation.matrix() for v in views])
    origin = centers.mean(axis=0)
    spread = np.median(np.linalg.norm(centers - origin, axis=1))
    if spread < 1e-5 or not np.isfinite(spread):
        sys.exit(5)
    up = unit(-rotations[:, 1].mean(axis=0))
    if np.mean(-rotations[:, 1] @ up) < .6:
        sys.exit(7)
    right = unit(np.cross(rotations[0, 2], up))
    rotation = np.stack([right, up, np.cross(right, up)])
    if options["baseline"] is not None:
        distance = np.linalg.norm(centers[0] - centers[-1])
        if (int(Path(views[0].name).stem) != 0 or int(Path(views[-1].name).stem) != options["count"] - 1 or
                distance < spread * .1):
            sys.exit(8)
        scale = options["baseline"] / distance
    else:
        scale = 2.5 / spread
    heights = (centers - origin) @ up * scale
    offset = max(1.65, .65 - heights.min())
    shift = np.array([0., offset, 0.]) - rotation @ origin * scale
    rec.transform(c.Sim3d(scale, c.Rotation3d(rotation), shift))
    return offset


def solve(options):
    import pycolmap as c

    w, h = prepare(range(options["count"]))
    c.logging.minloglevel = c.logging.WARNING
    angle = options["fov"]
    params = ""
    if angle is not None:
        focal = w / (2 * math.tan(math.radians(angle / 2)))
        params = f"{focal},{w / 2},{h / 2}"
    reader = c.ImageReaderOptions(camera_model="SIMPLE_PINHOLE", camera_params=params,
                                  default_focal_length_factor=.92)
    features = c.FeatureExtractionOptions(num_threads=4, max_image_size=1280)
    features.sift.max_num_features = 5600
    db = Path("features.db")
    c.extract_features(db, images, camera_mode=c.CameraMode.SINGLE, reader_options=reader,
                       extraction_options=features, device=c.Device.cpu)
    c.match_exhaustive(db, matching_options=c.FeatureMatchingOptions(num_threads=4), device=c.Device.cpu)
    opts = c.IncrementalPipelineOptions(num_threads=4, random_seed=7, min_model_size=5, max_num_models=3,
                                        ba_refine_focal_length=angle is None, ba_refine_extra_params=False)
    opts.mapper.init_min_num_inliers = 48
    opts.mapper.init_min_tri_angle = 7
    sparse = Path("models")
    sparse.mkdir()
    models = c.incremental_mapping(db, images, sparse, options=opts)
    if not models:
        sys.exit(5)
    model = max(models.values(), key=lambda m: (m.num_reg_images(), m.num_points3D()))
    views = sorted((model.images[i] for i in model.reg_image_ids()), key=lambda v: v.name)
    error = model.compute_mean_reprojection_error()
    if len(views) < 5 or model.num_points3D() < 80 or not 0 <= error <= 3:
        sys.exit(5)
    focal = float(next(iter(model.cameras.values())).params[0])
    fov = math.degrees(2 * math.atan2(w / 2, focal))
    if not 24.999999 <= fov <= 100.000001:
        sys.exit(6)
    offset = normalize(model, views, options)
    poses = []
    for view in views:
        pose = view.cam_from_world()
        x, y, z, wq = pose.rotation.quat
        forward = pose.rotation.matrix()[2]
        poses.append(dict(index=int(Path(view.name).stem), q=[wq, x, y, z], t=pose.translation.tolist(),
                          center=view.projection_center().tolist(), forward=forward.tolist(),
                          features=view.num_points3D))
    points = sorted(model.points3D)
    # Bound the private preview. Keep a deterministic sample for training on very large solves.
    points = [points[i] for i in np.linspace(0, len(points) - 1, min(len(points), 120000), dtype=int)]
    cells = np.empty(len(points), dtype=cloud_type)
    source = model.points3D
    for i, key in enumerate(points):
        p = source[key]
        cells[i] = (p.xyz, p.color)
    cells.tofile(points_file)
    report = dict(width=w, height=h, focal=focal, fov=fov, eye=offset, poses=poses, error=error,
                  tracks=model.compute_mean_track_length(), found=model.num_points3D(), retained=len(cells))
    Path("report.json").write_text(json.dumps(report, allow_nan=False), encoding="utf-8")


def restore(report):
    """Write just the registered cameras and XYZ/RGB samples to a fresh COLMAP folder for Brush."""
    poses = report["poses"]
    width, height = prepare([v["index"] for v in poses])
    if (width, height) != (report["width"], report["height"]):
        sys.exit(4)
    sparse = Path("source/sparse/0")
    sparse.mkdir(parents=True)
    with (sparse / "cameras.bin").open("xb") as out:
        f = report["focal"]
        out.write(struct.pack("<QIiQQ4d", 1, 1, 1, width, height, f, f, width / 2, height / 2))
    with (sparse / "images.bin").open("xb") as out:
        out.write(struct.pack("<Q", len(poses)))
        for view in poses:
            i = view["index"]
            out.write(struct.pack("<I7dI", i + 1, *view["q"], *view["t"], 1))
            out.write(f"{i:03d}.png".encode("ascii") + b"\0" + struct.pack("<Q", 0))
    cells = np.fromfile(points_file, dtype=cloud_type)
    if len(cells) != report["retained"]:
        sys.exit(9)
    with (sparse / "points3D.bin").open("xb") as out:
        out.write(struct.pack("<Q", len(cells)))
        for i, cell in enumerate(cells):
            out.write(struct.pack("<Q3d3BdQ", i + 1, *cell["xyz"], *cell["rgb"], 0, 0))


if __name__ == "__main__":
    task = json.loads(Path("task.json").read_text("utf8"))
    if task["action"] == "solve":
        solve(task)
    elif task["action"] == "prepare":
        restore(task["report"])
    else:
        sys.exit(9)
