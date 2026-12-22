"""Camera-aware four-frame EHI model and released checkpoint format."""

import math

import torch
from torch import nn
from torch.nn.attention import SDPBackend, sdpa_kernel

from .heads import GeometryHead, tactile_head
from .camera import ray_coordinates
from .checkpoint import MODEL_SCHEMA, read_model_state

IMAGE_HEIGHT, IMAGE_WIDTH = 288, 512


class MaskedTemporalCore(nn.Module):
    """Apply temporal and spatial attention with an explicit history mask.

    Native BoundedBatchAttention rejects masks. We explicitly call PyTorch's
    base MultiheadAttention.forward with the native parameter object, supplying
    a mask sliced together with each independent-sequence chunk. Nothing is
    monkeypatched. As in the native stable temporal path, math SDPA is used for
    length-four temporal attention; spatial attention retains its normal path.
    """

    def __init__(self, native: nn.Module, *, chunk_size: int = 8192):
        super().__init__()
        if type(chunk_size) is not int or not 1 <= chunk_size <= 8192:
            raise ValueError("temporal chunk_size must be an integer in [1,8192]")
        for name in ("input_proj", "temporal_pos_encoding", "layers", "norm"):
            if not hasattr(native, name):
                raise TypeError("native temporal module is missing " + name)
        for layer in native.layers:
            if (
                not isinstance(layer.temporal_attn, nn.MultiheadAttention)
                or not layer.temporal_attn.batch_first
            ):
                raise TypeError(
                    "native temporal attention must be batch-first MultiheadAttention"
                )
        self.native = native
        self.chunk_size = chunk_size

    def temporal_attention(self, attention, sequence, padding):
        if (
            sequence.ndim != 3
            or padding.shape != sequence.shape[:2]
            or padding.dtype != torch.bool
        ):
            raise ValueError("temporal sequence/padding shape differs")
        if padding.all(1).any():
            raise ValueError("each temporal sequence needs an observed current frame")
        parts = []
        with sdpa_kernel(SDPBackend.MATH):
            for first in range(0, len(sequence), self.chunk_size):
                last = first + self.chunk_size
                # Native BoundedBatchAttention slices Q/K/V separately. Keep
                # these distinct view objects: MHA's packed projection chooses
                # a different floating-point path when Q is K is V.
                query = sequence[first:last]
                key = sequence[first:last]
                value = sequence[first:last]
                value, _ = nn.MultiheadAttention.forward(
                    attention,
                    query,
                    key,
                    value,
                    key_padding_mask=padding[first:last],
                    need_weights=False,
                )
                parts.append(value)
        return torch.cat(parts, 0)

    def forward(self, visual, frame_valid=None):
        if visual.ndim != 4 or visual.shape[1] != 4:
            raise ValueError("shared visual features must be [B,4,N,D]")
        b, t, n, d = visual.shape
        if not b or not n:
            raise ValueError("empty visual batch/grid")
        if frame_valid is None:
            frame_valid = torch.ones((b, t), dtype=torch.bool, device=visual.device)
        if (
            frame_valid.shape != (b, t)
            or frame_valid.dtype != torch.bool
            or frame_valid.device != visual.device
        ):
            raise ValueError("frame_valid must be boolean [B,4] on the feature device")
        if not frame_valid[:, -1].all():
            raise ValueError("the current image must be observed")
        observed = frame_valid[:, :, None, None]
        # Invalid payload, including NaN, cannot enter projection or attention.
        x = self.native.input_proj(
            torch.where(observed, visual, torch.zeros_like(visual))
        )
        x = x.permute(0, 2, 1, 3).reshape(b * n, t, d)
        x = self.native.temporal_pos_encoding(x)
        x = x.reshape(b, n, t, d).permute(0, 2, 1, 3)
        padding = (~frame_valid)[:, None, :].expand(b, n, t).reshape(b * n, t)
        for layer in self.native.layers:
            sequence = x.permute(0, 2, 1, 3).reshape(b * n, t, d)
            sequence = sequence + self.temporal_attention(
                layer.temporal_attn,
                layer.temporal_norm(sequence),
                padding,
            )
            x = sequence.reshape(b, n, t, d).permute(0, 2, 1, 3)
            spatial = x.reshape(b * t, n, d)
            normalized = layer.spatial_norm(spatial)
            attended, _ = layer.spatial_attn(
                normalized, normalized, normalized, need_weights=False
            )
            x = (spatial + attended).reshape(b, t, n, d)
            x = x + layer.mlp(layer.mlp_norm(x))
            # Invalid queries are not observations in the following layer.
            x = torch.where(observed, x, torch.zeros_like(x))
        x = self.native.norm(x)
        return torch.where(observed, x, torch.zeros_like(x))


class VJEPAFeatures(nn.Module):
    """V-JEPA 2.1 B/16 with its rectangular patch tokens."""

    def __init__(self):
        super().__init__()
        from .vendor.vjepa21.vision_transformer import vit_base

        self.native = vit_base(
            img_size=(384, 384),
            patch_size=16,
            num_frames=64,
            tubelet_size=2,
            use_sdpa=True,
            use_rope=True,
            interpolate_rope=True,
            handle_nonsquare_inputs=True,
            img_temporal_dim_size=1,
            n_output_distillation=1,
        )

    def forward_window(self, normalized_rgb):
        b, t, c, h, w = normalized_rgb.shape
        if (t, c, h, w) != (4, 3, IMAGE_HEIGHT, IMAGE_WIDTH):
            raise ValueError("native rectangular T4 required")
        x = normalized_rgb.transpose(1, 2)
        tokens = self.native(x)
        if tokens.shape != (b, 2 * 18 * 32, 768):
            raise ValueError(
                "VJEPA 2.1 B full rectangular unpooled token shape differs"
            )
        patches = tokens.reshape(b, 2, 18 * 32, 768).repeat_interleave(2, dim=1)
        return patches, patches.mean(2)


class EHIPredictor(nn.Module):
    """Predict geometry and touch for the newest frame in each four-frame window."""

    def __init__(self, mano_root, touchanything_root):
        super().__init__()
        self.encoder = VJEPAFeatures()
        self.geometry = GeometryHead(mano_root)
        self.tactile, temporal = tactile_head(touchanything_root)
        self.shared = MaskedTemporalCore(temporal)
        self.calibration = nn.Sequential(
            nn.Linear(7, 128), nn.GELU(), nn.Linear(128, 768)
        )
        self.register_buffer(
            "K_scale",
            torch.tensor(
                [[512.0, 512.0, 512.0], [288.0, 288.0, 288.0], [1.0, 1.0, 1.0]]
            ),
        )
        self.register_buffer(
            "rgb_mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        )
        self.register_buffer(
            "rgb_std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        )

    @classmethod
    def from_checkpoint(cls, checkpoint, *, mano_root, touchanything_dir, device="cpu"):
        """Load a released checkpoint and return a model ready for inference."""
        state = read_model_state(checkpoint)
        model = cls(mano_root, touchanything_dir)
        model.load_canonical_state(state)
        return model.to(device).eval().requires_grad_(False)

    def _validate_input(self, rgb, frame_valid, time_offsets):
        if (
            rgb.ndim != 5
            or rgb.shape[1:] != (4, 3, IMAGE_HEIGHT, IMAGE_WIDTH)
            or not len(rgb)
        ):
            raise ValueError("RGB must be nonempty [B,4,3,288,512]")
        if (
            frame_valid.shape != rgb.shape[:2]
            or frame_valid.dtype != torch.bool
            or frame_valid.device != rgb.device
        ):
            raise ValueError("frame_valid must be boolean [B,4] on the RGB device")
        if not frame_valid[:, -1].all():
            raise ValueError("current reference RGB must be observed")
        if rgb.dtype != torch.uint8 and not rgb.is_floating_point():
            raise TypeError("RGB must be uint8 or floating [0,1]")
        if time_offsets is None:
            time_offsets = torch.arange(4, device=rgb.device).expand(len(rgb), 4) - 3
        if time_offsets.shape != rgb.shape[:2] or time_offsets.device != rgb.device:
            raise ValueError("time_offsets must be [B,4] on the RGB device")
        if (
            not torch.isfinite(time_offsets).all()
            or (time_offsets > 0).any()
            or (time_offsets[:, -1] != 0).any()
        ):
            raise ValueError(
                "time_offsets must be finite, past/current only, and end in zero"
            )
        return time_offsets

    def visual_features(self, rgb, frame_valid, K, K_valid):
        b = len(rgb)
        if (
            K is None
            or K_valid is None
            or K.shape != (b, 4, 3, 3)
            or K_valid.shape != (b, 4)
        ):
            raise ValueError("explicit per-frame K and validity required")
        observed = frame_valid[:, :, None, None, None]
        x = torch.where(observed, rgb, 0).float()
        if rgb.dtype == torch.uint8:
            x = x / 255.0
        elif not torch.isfinite(x).all() or (x < 0).any() or (x > 1).any():
            raise ValueError("invalid RGB")
        x = (x - self.rgb_mean[None]) / self.rgb_std[None]
        x = torch.where(observed, x, x[:, -1:].expand_as(x))
        patches, classes = self.encoder.forward_window(x)
        good = K_valid.bool() & frame_valid
        safe = torch.where(good[..., None, None], K, torch.zeros_like(K))
        if not torch.isfinite(safe).all():
            raise ValueError("valid K must be finite")
        if ((safe[..., 0, 0] <= 0) & good).any() or (
            (safe[..., 1, 1] <= 0) & good
        ).any():
            raise ValueError("positive calibrated focal length required")
        if good.any() and not torch.allclose(
            safe[good][:, 2],
            safe.new_tensor([0, 0, 1]).expand(int(good.sum()), 3),
            atol=1e-5,
        ):
            raise ValueError("invalid K projective row")
        kinput = torch.cat(
            ((safe / self.K_scale)[..., :2, :].flatten(-2), good[..., None].to(safe)),
            dim=-1,
        )
        kfeatures = self.calibration(kinput) * good[..., None]
        patches = patches + kfeatures[:, :, None]
        classes = classes + kfeatures
        return self.shared(patches, frame_valid), classes

    def forward(
        self,
        rgb,
        *,
        frame_valid,
        K,
        K_valid,
        time_offsets=None,
        left_right_corner_order=None,
    ):
        offsets = self._validate_input(rgb, frame_valid, time_offsets)
        visual, cls = self.visual_features(rgb, frame_valid, K, K_valid)
        b = len(rgb)
        native = self.geometry.backbone
        contact, response = self._surface_output(visual[:, -1:])
        p = native.patch_proj(visual)
        yy, xx = torch.meshgrid(
            torch.linspace(-1, 1, 18, device=p.device),
            torch.linspace(-1, 1, 32, device=p.device),
            indexing="ij",
        )
        coordinates = torch.stack((xx, yy), -1).reshape(576, 2).to(p)
        rays = ray_coordinates(K, K_valid.bool() & frame_valid)
        coordinates = coordinates + 0.5 * rays.to(p)
        p = p + native.coord_proj(coordinates)
        memory = torch.cat((native.global_proj(cls)[:, :, None], p), 2)
        memory = (
            memory
            + native.time_proj(offsets.to(memory)[..., None])[:, :, None]
            + native.view_embed.weight[0]
        )
        memory = memory.reshape(b, 4 * 577, -1)
        padding = (~frame_valid)[:, :, None].expand(b, 4, 577).reshape(b, -1)
        q = native.hand_embed.weight[:, None] + native.anchor_embed.weight[None]
        query = (
            q.reshape(1, 42, -1) + native.time_proj(offsets[:, -1:].to(memory))[:, None]
        )
        query = native.decoder(query, memory, memory_key_padding_mask=padding)
        geometry = self._geometry_output(
            query.reshape(b, 2, 21, -1), left_right_corner_order, contact
        )
        return dict(geometry, contact_logits=contact, intensity=response)

    def _geometry_output(self, query, left_right_corner_order, contact_logits):
        native = self.geometry
        raw = native.hand_head(query.mean(2)).float()
        pose = math.pi * torch.tanh(raw[..., :48])
        beta = 3 * torch.tanh(raw[..., 48:58])
        translation = raw[..., 58:61]
        with torch.autocast(device_type=query.device.type, enabled=False):
            vv, jj, aa = [], [], []
            for hand, mano in enumerate(native.mano):
                out = mano(pose[:, hand], beta[:, hand])
                vertices = out.verts + translation[:, hand, None]
                joints = out.joints + translation[:, hand, None]
                anchors = (
                    vertices[:, mano.th_faces[native.anchor_faces]]
                    * native.anchor_bary[None, :, :, None]
                ).sum(2)
                if hand == 0 and left_right_corner_order is not None:
                    alternate = (
                        vertices[:, native.mano[1].th_faces[native.anchor_faces]]
                        * native.anchor_bary[None, :, :, None]
                    ).sum(2)
                    anchors = torch.where(
                        left_right_corner_order[:, None, None], alternate, anchors
                    )
                vv.append(vertices)
                jj.append(joints)
                aa.append(anchors)
            vertices, joints, anchors = (
                torch.stack(value, 1) for value in (vv, jj, aa)
            )
        endpoints = native.endpoint_head(query).float()
        indices = torch.stack(
            [mano.th_faces[native.anchor_faces] for mano in native.mano]
        )
        indices = indices[None].expand(len(query), -1, -1, -1).clone()
        if left_right_corner_order is not None:
            indices[:, 0] = torch.where(
                left_right_corner_order[:, None, None], indices[:, 1], indices[:, 0]
            )
        contact_on_faces = torch.gather(
            contact_logits.sigmoid(), 2, indices.flatten(2)
        ).reshape_as(indices)
        anchor_contact = (contact_on_faces * native.anchor_bary[None, None]).sum(-1)
        return dict(
            vertices=vertices,
            joints=joints,
            anchors=anchors,
            endpoints=endpoints,
            field=endpoints - anchors,
            anchor_contact=anchor_contact,
            anchor_contact_vertex_indices=indices,
            pose=pose,
            betas=beta,
        )

    def _surface_output(self, visual):
        native = self.tactile
        b = len(visual)
        queries = native.pose(visual.new_zeros(b, 1, 42, 3))
        fused = native.fusion(visual, queries).reshape(b * 2, 21, -1)
        joints = native.joint_projection(fused)
        width = native.vertex_queries.shape[-1]
        vertex = (
            native.vertex_queries[None].expand(b, -1, -1, -1).reshape(b * 2, 778, width)
        )
        attended, _ = native.vertex_attention(
            vertex, joints, joints, need_weights=False
        )
        vertex = native.vertex_norm(vertex + attended).reshape(b, 2, 778, width)
        contact = native.contact_decoder(vertex).squeeze(-1).float()
        response = torch.nn.functional.softplus(
            native.decoder(vertex).squeeze(-1).float(), beta=5.0
        )
        return contact, response

    def load_canonical_state(self, state):
        if (
            not isinstance(state, dict)
            or set(state) != {"schema", "encoder", "shared", "calibration", "G", "T"}
            or state["schema"] != MODEL_SCHEMA
        ):
            raise ValueError("Expected a Touch-AoE ViT-B/16 model checkpoint")
        for group, module in (
            ("encoder", self.encoder),
            ("shared", self.shared.native),
            ("calibration", self.calibration),
            ("G", self.geometry),
            ("T", self.tactile),
        ):
            reference = {
                k: v
                for k, v in module.state_dict().items()
                if group != "G" or not k.startswith("mano.")
            }
            if reference.keys() != state[group].keys() or any(
                reference[k].shape != state[group][k].shape for k in reference
            ):
                raise ValueError(f"Incompatible checkpoint tensors in {group}")
            if group == "G":
                missing, unexpected = module.load_state_dict(state[group], strict=False)
                if unexpected or any(not name.startswith("mano.") for name in missing):
                    raise ValueError("Geometry weights are incomplete")
            else:
                module.load_state_dict(state[group], strict=True)
