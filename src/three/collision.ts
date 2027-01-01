import type { Collider } from './config';

export interface Vec2 {
  x: number;
  z: number;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function resolveCircleVsCircle(pos: Vec2, radius: number, cx: number, cz: number, cr: number): void {
  let dx = pos.x - cx;
  let dz = pos.z - cz;
  const minDist = radius + cr;
  const d2 = dx * dx + dz * dz;
  if (d2 >= minDist * minDist) return;
  let d = Math.sqrt(d2);
  if (d < 1e-5) {
    dx = 1;
    dz = 0;
    d = 1;
  }
  const push = minDist - d;
  pos.x += (dx / d) * push;
  pos.z += (dz / d) * push;
}

function resolveCircleVsBox(pos: Vec2, radius: number, minX: number, maxX: number, minZ: number, maxZ: number): void {
  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
  let dx = pos.x - closestX;
  let dz = pos.z - closestZ;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return;

  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    const push = radius - d;
    pos.x += (dx / d) * push;
    pos.z += (dz / d) * push;
    return;
  }

  // Pusat pemain berada di dalam kotak: dorong keluar lewat sisi terdekat.
  const toLeft = Math.abs(pos.x - minX);
  const toRight = Math.abs(maxX - pos.x);
  const toTop = Math.abs(pos.z - minZ);
  const toBottom = Math.abs(maxZ - pos.z);
  const m = Math.min(toLeft, toRight, toTop, toBottom);
  if (m === toLeft) pos.x = minX - radius;
  else if (m === toRight) pos.x = maxX + radius;
  else if (m === toTop) pos.z = minZ - radius;
  else pos.z = maxZ + radius;
}

/**
 * Selesaikan tabrakan pemain (lingkaran) terhadap batas ruang dan collider.
 * Dipanggil beberapa iterasi agar sudut-sudut sempit tetap stabil.
 */
export function resolvePlayer(
  position: Vec2,
  radius: number,
  colliders: readonly Collider[],
  bounds: RoomBounds,
  iterations = 4,
): Vec2 {
  const p: Vec2 = { x: position.x, z: position.z };
  for (let it = 0; it < iterations; it++) {
    for (const c of colliders) {
      if (c.kind === 'circle') resolveCircleVsCircle(p, radius, c.x, c.z, c.r);
      else resolveCircleVsBox(p, radius, c.minX, c.maxX, c.minZ, c.maxZ);
    }
    p.x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, p.x));
    p.z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, p.z));
  }
  return p;
}

/** Hitung vektor gerak dunia dari arah hadap (forward) dan input kiri/kanan. */
export function moveDirection(forwardX: number, forwardZ: number, inputForward: number, inputStrafe: number): Vec2 {
  const len = Math.hypot(forwardX, forwardZ);
  if (len < 1e-6) return { x: 0, z: 0 };
  const fx = forwardX / len;
  const fz = forwardZ / len;
  // right = rotasi -90° dari forward pada bidang XZ
  const rx = -fz;
  const rz = fx;
  let mx = fx * inputForward + rx * inputStrafe;
  let mz = fz * inputForward + rz * inputStrafe;
  const mag = Math.hypot(mx, mz);
  if (mag > 1) {
    mx /= mag;
    mz /= mag;
  }
  return { x: mx, z: mz };
}

/** Deadzone radial untuk joystick / thumbstick. */
export function applyDeadzone(x: number, y: number, deadzone = 0.16): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return { x: (x / mag) * scaled, y: (y / mag) * scaled };
}

/** Yaw rig agar kamera (menghadap -Z lokal) mengarah ke target. */
export function yawLookAt(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

export function forwardFromYaw(yaw: number): Vec2 {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export function yawFromForward(forwardX: number, forwardZ: number): number {
  return Math.atan2(-forwardX, -forwardZ);
}

export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
