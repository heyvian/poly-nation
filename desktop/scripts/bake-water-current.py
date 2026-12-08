"""Bake an illustrative surface-current field from the digitized West Village waterways."""
import json
from pathlib import Path
import re

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
WIDTH, HEIGHT = 1200, 640


def water_mask(source, key):
    coordinates = re.search(rf"^  {key}: (\[.*?^  \])", source, re.M | re.S)
    triangles = json.loads(re.sub(r",\s*\]", "]", coordinates[1]))
    image = Image.new("L", (2 * WIDTH, 2 * HEIGHT))
    draw = ImageDraw.Draw(image)
    for ax, ay, bx, by, cx, cy in triangles:
        draw.polygon([(2 * ax, 2 * ay), (2 * bx, 2 * by), (2 * cx, 2 * cy)], fill=255)
    return np.asarray(image.resize((WIDTH, HEIGHT), Image.Resampling.BOX)) >= 128


def canal_potential(river, canal):
    # Let the Bow's west-to-east fall drive the side channels at each mouth.
    # Dry neighbours are absent from the stencil, so banks and blind ends are closed.
    y, x = np.where(canal & ~river)
    count = len(x)
    ids = np.full(canal.shape, count, dtype=np.int32)
    ids[y, x] = np.arange(count)
    neighbours, degree = [], np.zeros(count)
    forcing = np.zeros(count)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        u, v = np.clip(x + dx, 0, WIDTH - 1), np.clip(y + dy, 0, HEIGHT - 1)
        at_river = river[v, u]
        degree += (river | canal)[v, u]
        forcing += u * at_river
        neighbours.append(ids[v, u])
    # This small anchor keeps isolated basins numerically well-conditioned enough
    # to solve alongside connected canals and gives them almost no surface drift.
    degree += 1e-8
    initial = x.astype(float)
    forcing += initial * 1e-8

    def stencil(values):
        padded = np.append(values, 0)
        return degree * values - padded[neighbours].sum(axis=0)

    potential = initial.copy()
    residual = forcing - stencil(potential)
    direction = residual.copy()
    error = residual @ residual
    for _ in range(3000):
        if error < 1e-11:
            break
        gradient = stencil(direction)
        scale = error / (direction @ gradient)
        potential += scale * direction
        residual -= scale * gradient
        next_error = residual @ residual
        direction = residual + (next_error / error) * direction
        error = next_error
    field = np.broadcast_to(np.arange(WIDTH, dtype=float), canal.shape).copy()
    field[y, x] = potential
    return field


def canal_velocity(river, canal):
    potential = canal_potential(river, canal)
    wet = river | canal
    velocities = []
    for axis in (1, 0):
        ahead = (np.roll(potential, -1, axis) - potential) * np.roll(wet, -1, axis)
        behind = (potential - np.roll(potential, 1, axis)) * np.roll(wet, 1, axis)
        velocities.append((ahead + behind) / 2)
    vector = np.stack(velocities, axis=-1)
    speed = np.linalg.norm(vector, axis=-1, keepdims=True)
    return vector * (1 - np.exp(-speed / .65)) / np.maximum(1e-5, speed)


def river_velocity(river):
    columns = np.flatnonzero(river.any(axis=0))
    north = np.array([np.flatnonzero(river[:, x])[0] for x in columns])
    south = np.array([np.flatnonzero(river[:, x])[-1] for x in columns])
    x = np.arange(WIDTH)

    def smooth_bank(bank):
        sampled = np.interp(x, columns, bank)
        kernel = np.hanning(61)
        return np.convolve(np.pad(sampled, 30, "edge"), kernel / kernel.sum(), mode="valid")

    north, south = smooth_bank(north), smooth_bank(south)
    lane = np.clip((np.arange(HEIGHT)[:, None] - north) / np.maximum(1, south - north), 0, 1)
    slope = (1 - lane) * np.gradient(north) + lane * np.gradient(south)
    return np.stack([1 / np.hypot(1, slope), slope / np.hypot(1, slope)], axis=-1)


def main():
    source = (ROOT / "assets/data/west-village-water.js").read_text()
    river, canal = (water_mask(source, key) for key in ("river", "canals"))
    velocity = np.where(river[..., None], river_velocity(river), canal_velocity(river, canal))
    # Extend the flow a texel beyond the polygon to keep interpolation smooth at a drawn bank.
    wet = river | canal
    adjacent = np.zeros_like(velocity)
    count = np.zeros_like(wet, dtype=int)
    for axis, step in ((0, -1), (0, 1), (1, -1), (1, 1)):
        near = np.roll(wet, step, axis)
        adjacent += np.roll(velocity, step, axis=axis) * near[..., None]
        count += near
    extended = np.where(wet[..., None], velocity, adjacent / np.maximum(1, count[..., None]))
    image = np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
    image[..., :2] = np.round(128 + 127 * extended).clip(0, 255).astype(np.uint8)
    image[..., 2] = np.where(canal, 255, 0)
    Image.fromarray(image).save(ROOT / "desktop/viewer/water-current.png", optimize=True)


if __name__ == "__main__":
    main()
