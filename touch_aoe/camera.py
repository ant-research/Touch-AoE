"""Camera rays for the geometry decoder."""

import torch


def ray_coordinates(K, valid, *, rows=18, cols=32, stride=16):
    """Back-project patch centers in the actual augmented image coordinates."""
    with torch.autocast(device_type=K.device.type, enabled=False):
        K = K.float()
        identity = torch.eye(3, device=K.device)
        safe = torch.where(valid[..., None, None], K, identity)
        y, x = torch.meshgrid(
            torch.arange(rows, device=K.device, dtype=K.dtype) * stride
            + (stride - 1) / 2,
            torch.arange(cols, device=K.device, dtype=K.dtype) * stride
            + (stride - 1) / 2,
            indexing="ij",
        )
        dx = x.flatten() - safe[..., 0, 2, None]
        dy = y.flatten() - safe[..., 1, 2, None]
        fx, skew = safe[..., 0, :2].unbind(-1)
        cross, fy = safe[..., 1, :2].unbind(-1)
        determinant = (fx * fy - skew * cross)[..., None]
        rays = torch.stack(
            (
                fy[..., None] * dx - skew[..., None] * dy,
                fx[..., None] * dy - cross[..., None] * dx,
            ),
            dim=-1,
        )
        rays = rays / determinant[..., None]
        return torch.where(valid[..., None, None], rays.clamp(-3, 3), 0.0)
