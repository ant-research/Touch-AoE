"""Render calibrated Touch-AoE predictions as a five-panel MP4 or GIF."""

import argparse
from contextlib import ExitStack
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFont

from .infer import read_camera

_SURFACE_KEYS = {"response": "intensity", "contact": "contact"}
_RAMP = np.array([[87, 73, 151], [231, 93, 74], [255, 216, 116]])
_HAND_COLORS = ((87, 213, 237), (183, 233, 146))


def project(points, camera):
    pixels = points @ camera.T
    valid = np.isfinite(pixels).all(axis=-1) & (pixels[..., 2] > 1e-6)
    xy = pixels[..., :2] / np.where(valid, pixels[..., 2], 1)[..., None]
    return xy, valid


def in_frame(xy, valid, image):
    return valid & ((xy >= 0) & (xy < image.size)).all(axis=-1)


def draw_geometry(image, camera, joints, anchors, endpoints):
    draw = ImageDraw.Draw(image, "RGBA")
    joint_xy, joint_valid = project(joints, camera)
    anchor_xy, anchor_valid = project(anchors, camera)
    end_xy, end_valid = project(endpoints, camera)
    visible_joints = in_frame(joint_xy, joint_valid, image)
    visible_vectors = in_frame(anchor_xy, anchor_valid, image) & in_frame(
        end_xy, end_valid, image
    )
    for side, color in enumerate(_HAND_COLORS):
        for start, end in zip(
            anchor_xy[side, visible_vectors[side]], end_xy[side, visible_vectors[side]]
        ):
            draw.line((*start, *end), fill=(*color, 150), width=1)
            x, y = end
            draw.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(*color, 170))
        for x, y in joint_xy[side, visible_joints[side]]:
            draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=color, outline=(22, 30, 43))


def draw_surface(image, camera, vertices, scores, maximum):
    points = vertices.reshape(-1, 3)
    xy, valid = project(points, camera)
    flat = scores.ravel()
    visible = in_frame(xy, valid, image) & np.isfinite(flat)
    xy = xy[visible]
    depth = points[visible, 2]
    values = np.clip(flat[visible] / maximum, 0, 1)
    colors = np.stack(
        [np.interp(values, (0, 0.5, 1), channel) for channel in _RAMP.T], axis=1
    ).astype(int)
    draw = ImageDraw.Draw(image, "RGBA")
    # Draw nearer samples last when projected vertices overlap.
    for index in np.argsort(depth)[::-1]:
        x, y = xy[index]
        alpha = int(50 + 190 * values[index])
        draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(*colors[index], alpha))


def preview_frame(rgb, camera, values, surface, maximum, font):
    geometry = rgb.copy()
    heatmap = rgb.copy()
    draw_geometry(
        geometry, camera, values["joints"], values["anchors"], values["endpoints"]
    )
    draw_surface(
        heatmap, camera, values["vertices"], values[_SURFACE_KEYS[surface]], maximum
    )
    width, height = rgb.size
    title_height, footer_height, gap = 27, 27, 4
    canvas = Image.new(
        "RGB", (width * 3 + gap * 2, height + title_height + footer_height), "#172131"
    )
    draw = ImageDraw.Draw(canvas)
    title = (
        "Relative tactile response" if surface == "response" else "Contact probability"
    )
    for column, (name, panel) in enumerate(
        zip(("Input RGB", "Hand joints + SIF", title), (rgb, geometry, heatmap))
    ):
        x = column * (width + gap)
        draw.text((x + 9, 6), name, font=font, fill="#f4f7fb")
        canvas.paste(panel, (x, title_height))
    legend_y = title_height + height + 6
    draw.text((9, legend_y), "Touch-AoE | FeelFormer-Base", font=font, fill="#d7e1ef")
    draw.text((width + gap + 9, legend_y), "Left hand", font=font, fill=_HAND_COLORS[0])
    draw.text(
        (width + gap + 85, legend_y), "Right hand", font=font, fill=_HAND_COLORS[1]
    )
    x = 2 * (width + gap) + 9
    for offset in range(76):
        color = tuple(int(np.interp(offset / 75, (0, 0.5, 1), c)) for c in _RAMP.T)
        draw.line(
            (x + 19 + offset, legend_y + 4, x + 19 + offset, legend_y + 13), fill=color
        )
    draw.text((x, legend_y), "0", font=font, fill="#d7e1ef")
    draw.text((x + 101, legend_y), f"{maximum:g}", font=font, fill="#d7e1ef")
    return canvas


def palm_map(vertices, faces, side, width, height):
    """Cache frontmost MANO triangle and barycentric weights per palm pixel."""
    x, y, z = vertices.T
    xy = np.column_stack(((2 * side - 1) * z, (2 * side - 1) * x))
    scale = min(width, height) * 0.9 / np.ptp(xy, axis=0).max()
    xy = (xy - (xy.min(0) + xy.max(0)) / 2) * scale + [width / 2, height / 2]
    depth = np.full((height, width), -np.inf)
    ids = np.zeros((height, width, 3), int)
    weights = np.zeros_like(ids, dtype=float)
    for face in faces:
        triangle = xy[face]
        a, b, c = triangle
        basis = np.column_stack((a - c, b - c))
        if abs(np.linalg.det(basis)) < 1e-7:
            continue
        x0, y0 = triangle.min(0).astype(int)
        x1, y1 = triangle.max(0).astype(int)
        j, i = np.mgrid[y0 : y1 + 1, x0 : x1 + 1]
        uv = (np.stack([i, j], -1) + 0.5 - c) @ np.linalg.inv(basis).T
        w = np.dstack((uv, 1 - uv.sum(-1)))
        d = w @ -y[face]
        mask = (w.min(-1) >= 0) & (d > depth[j, i])
        pixels = j[mask], i[mask]
        depth[pixels], ids[pixels], weights[pixels] = d[mask], face, w[mask]
    pixels = np.isfinite(depth)
    return pixels, ids[pixels], weights[pixels]


def hand_views(root, width, height):
    from manotorch.manolayer import ManoLayer

    views = []
    for side, name in enumerate(("left", "right")):
        layer = ManoLayer(
            side=name, mano_assets_root=str(root), use_pca=False, flat_hand_mean=True
        )
        faces = layer.th_faces.numpy()
        palm = palm_map(layer.th_v_template.numpy()[0], faces, side, width // 2, height)
        views.append((faces, palm))
    return views


def compose(panels):
    width, height = panels[0].size
    gap = max(4, round(width * 0.02))
    header = round(width * 0.12)
    canvas = Image.new("RGB", (5 * width + 4 * gap, height + header), "#f5f6f7")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=round(width * 0.066))
    for i, (title, panel) in enumerate(
        zip(("RGB", "Pose", "SIF", "Contact", "Response"), panels)
    ):
        x = i * (width + gap)
        draw.text(
            (x + width / 2, header / 2), title, anchor="mm", font=font, fill="#526977"
        )
        canvas.paste(panel, (x, header))
    return canvas


def five_fields(rgb, camera, values, views, maximum):
    width, height = rgb.size
    pose, sif = rgb.copy(), rgb.copy()
    mesh = ImageDraw.Draw(pose, "RGBA")
    vectors = ImageDraw.Draw(sif)
    points, valid = project(values["vertices"], camera)
    starts, ok = project(values["anchors"], camera)
    ends, visible = project(values["endpoints"], camera)
    lines = in_frame(starts, ok, rgb) & in_frame(ends, visible, rgb)
    contact = Image.new("RGB", rgb.size, "#fafbf9")
    response = contact.copy()
    font = ImageFont.load_default(size=max(10, height // 14))
    for side, (faces, (mask, ids, weights)) in enumerate(views):
        color = ((0, 207, 210), (255, 168, 32))[side]
        for triangle in points[side, faces[valid[side, faces].all(1)]]:
            mesh.polygon(
                [tuple(p) for p in triangle], fill=(*color, 95), outline=(*color, 175)
            )
        for start, end in zip(starts[side, lines[side]], ends[side, lines[side]]):
            vectors.line((*start, *end), fill="#384150", width=5)
            vectors.line((*start, *end), fill="white", width=3)
            x, y = end
            vectors.ellipse((x - 2, y - 2, x + 2, y + 2), fill="#ff328b")
        prob = values["contact"][side]
        gated = np.where(prob >= 0.5, values["intensity"][side] / maximum, 0)
        for panel, scores, ramp in (
            (contact, prob, ["#e3ecf1", "#00a57f"]),
            (response, gated, ["#e8eff2", "#ffc43d", "#ff7800", "#d7193f", "#68002d"]),
        ):
            samples = (scores[ids] * weights).sum(-1).clip(0, 1)
            colors = np.array([ImageColor.getrgb(c) for c in ramp])
            pixels = np.full((*mask.shape, 3), (250, 251, 249), np.uint8)
            pixels[mask] = np.column_stack(
                [
                    np.interp(samples, np.linspace(0, 1, len(ramp)), ch)
                    for ch in colors.T
                ]
            )
            left = side * (width // 2)
            panel.paste(Image.fromarray(pixels), (left, 0))
            ImageDraw.Draw(panel).text(
                (left + width // 4, height * 0.92),
                "LR"[side],
                font=font,
                anchor="mm",
                fill="#425665",
            )
    return compose([rgb, pose, sif, contact, response])


def render(
    video,
    predictions,
    camera,
    output,
    *,
    width=384,
    surface=None,
    mano_root=Path("external/mano"),
    response_max=1.0,
):
    """Project a prediction archive onto the source video with its pixel-space K."""
    if not np.isfinite(response_max) or response_max <= 0:
        raise ValueError("Response color scale must be finite and positive")
    maximum = 1.0 if surface == "contact" else response_max
    shapes = {
        "vertices": (2, 778, 3),
        "joints": (2, 21, 3),
        "anchors": (2, 21, 3),
        "endpoints": (2, 21, 3),
    }
    for key in _SURFACE_KEYS.values() if surface is None else [_SURFACE_KEYS[surface]]:
        shapes[key] = (2, 778)
    views = None
    with np.load(predictions) as archive:
        indices, times = archive["frame_indices"], archive["timestamps"]
        count = len(indices)
        values = {name: archive[name] for name in shapes}
    if (
        not count
        or not np.array_equal(indices, np.arange(count))
        or times.shape != (count,)
    ):
        raise ValueError("Expected one prediction per frame in decode order")
    for name, shape in shapes.items():
        if values[name].shape != (count, *shape):
            raise ValueError(f"Unexpected prediction shape for {name}")

    font = ImageFont.load_default(size=13)
    frames = []
    output.parent.mkdir(parents=True, exist_ok=True)
    mp4 = output.suffix.lower() == ".mp4"
    if video.resolve() == output.resolve():
        raise ValueError("Use a different output path from the input video")
    with ExitStack() as stack:
        container = stack.enter_context(av.open(str(video)))
        rate = container.streams.video[0].average_rate or Fraction(30)
        fps = float(rate)
        encoded = 0
        pts = 0
        if mp4:
            dest = stack.enter_context(
                av.open(str(output), "w", options={"movflags": "+faststart"})
            )
            stream = dest.add_stream("libx264", rate=rate, options={"crf": "15"})
            stream.pix_fmt = "yuv420p"
            stream.codec_context.time_base = Fraction(1, 90000)
        for index, frame in enumerate(container.decode(video=0)):
            if index >= count:
                raise ValueError("The video contains more frames than the predictions")
            height = max(1, round(frame.height * width / frame.width))
            image = frame.to_image().resize((width, height), Image.Resampling.LANCZOS)
            scaled = np.diag((width / frame.width, height / frame.height, 1)) @ camera
            row = {key: value[index] for key, value in values.items()}
            if surface is None:
                if views is None:
                    views = hand_views(mano_root, width, round(height * 0.84))
                panel = five_fields(image, scaled, row, views, maximum)
            else:
                panel = preview_frame(image, scaled, row, surface, maximum, font)
            if not mp4:
                frames.append(panel)
                continue
            if index == 0:
                stream.width, stream.height = (v + v % 2 for v in panel.size)
            picture = av.VideoFrame.from_image(panel)
            picture.time_base = stream.codec_context.time_base
            if index:
                delta = times[index] - times[index - 1]
                duration = delta if np.isfinite(delta) and delta > 0 else 1 / fps
                pts += max(1, round(duration / picture.time_base))
            picture.pts = pts
            dest.mux(stream.encode(picture))
            encoded += 1
        if mp4:
            if encoded != count:
                raise ValueError(
                    "The prediction archive contains more frames than the video"
                )
            dest.mux(stream.encode())
            return
    if len(frames) != count:
        raise ValueError("The prediction archive contains more frames than the video")
    time_ms = np.diff(times) * 1000
    nominal_ms = 1000 / fps
    durations = np.r_[
        np.where(np.isfinite(time_ms) & (time_ms > 0), time_ms, nominal_ms), nominal_ms
    ]
    durations = np.maximum(
        10, np.diff(np.r_[0, (durations.cumsum() / 10).round()]) * 10
    )
    frames[0].save(
        output,
        save_all=True,
        append_images=frames[1:],
        duration=durations.astype(int).tolist(),
        loop=0,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--predictions", required=True, type=Path)
    parser.add_argument("--camera", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--mano-root", type=Path, default=Path("external/mano"))
    parser.add_argument(
        "--surface",
        choices=tuple(_SURFACE_KEYS),
        help="Use the legacy three-panel layout with one surface",
    )
    parser.add_argument(
        "--response-max",
        type=float,
        default=1.0,
        help="Upper value of the response color scale",
    )
    parser.add_argument(
        "--width", default=384, type=int, help="Width of each panel in pixels"
    )
    args = parser.parse_args()
    if args.width < 192 or args.output.suffix.lower() not in (".mp4", ".gif"):
        parser.error(
            "Expected an .mp4 or .gif output and a panel width of at least 192 pixels"
        )
    render(
        args.video,
        args.predictions,
        read_camera(args.camera),
        args.output,
        width=args.width,
        surface=args.surface,
        mano_root=args.mano_root,
        response_max=args.response_max,
    )
    print(f"Wrote {args.output}")


if __name__ == "__main__":
    main()
