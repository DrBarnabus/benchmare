import * as T from './vendor/three.js'

const { sin, cos, atan2, acos, hypot, PI } = Math
const { smoothstep, clamp, lerp } = T.MathUtils
const tau = 2 * PI
export const ground = -0.875

export function readRig(body) {
  const { skeleton } = body
  const [root, neck, head, ...limbs] = skeleton.bones
  const ears = limbs.slice(0, 2)
  const tail = limbs.slice(2, 7)
  if (skeleton.bones.length !== 26 || head.name !== 'Head') throw Error('Unexpected horse rig')
  const legs = Array.from({ length: 4 }, (_, i) => {
    const joints = limbs.slice(7 + 4 * i, 11 + 4 * i)
    const pivots = joints.map(({ position }) => [position.y, position.z])
    return { joints, pivots, side: Math.sign(joints[0].position.x), isFront: i < 2 }
  })
  skeleton.bones.forEach((joint, i) => (joint.index = i))

  function bindHair(geometry, material, weights) {
    const pos = geometry.attributes.position
    const indices = new Uint16Array(pos.count * 4)
    const values = new Float32Array(pos.count * 4)
    for (let i = 0; i < pos.count; i++) {
      const parts = weights[i]
      let sum = 0
      parts.forEach(([joint, w], j) => {
        indices[4 * i + j] = joint.index
        values[4 * i + j] = w
        sum += w
      })
      if (parts.length > 4 || Math.abs(1 - sum) > 0.0001) throw Error('Invalid skin weights')
    }
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(values, 4))
    const mesh = new T.SkinnedMesh(geometry, material)
    mesh.bind(skeleton, new T.Matrix4())
    mesh.frustumCulled = false
    return mesh
  }

  function tailWeights(y) {
    const t = clamp((0.205 - y) / 0.17, 0, 4),
      i = Math.min(3, Math.floor(t))
    return [
      [tail[i], 1 - (t - i)],
      [tail[i + 1], t - i],
    ]
  }
  function neckWeights(y, z) {
    const h = smoothstep(z + 0.35 * y, 0.655, 0.786)
    const n = smoothstep(y + 0.42 * z, 0.24, 0.565)
    return [
      [head, h],
      [neck, n * (1 - h)],
      [root, (1 - n) * (1 - h)],
    ]
  }
  return { root, neck, head, ears, tail, legs, bindHair, neckWeights, tailWeights }
}

// Footfall offsets, fraction of the cycle on the ground, reach and lift.
export const gaits = [
  { hz: 0, beats: [0, 0, 0, 0], stance: 1, reach: 0, lift: 0 },
  { hz: 0.88, beats: [0, 0.5, 0.75, 0.25], stance: 0.62, reach: 0.268, lift: 0.097 },
  { hz: 1.36, beats: [0, 0.5, 0.5, 0], stance: 0.415, reach: 0.302, lift: 0.178 },
  { hz: 1.72, beats: [0.48, 0.34, 0.14, 0], stance: 0.275, reach: 0.385, lift: 0.246 },
]

function stride(leg, index, gait, cycle) {
  const { stance, reach, lift, beats } = gaits[gait]
  const { side, isFront } = leg
  if (!gait) return [-side * (isFront ? 0.047 : 0.072), 0, 0, 0]
  const p = (cycle + 1 - beats[index]) % 1
  const swing = Math.max(0, (p - stance) / (1 - stance))
  const t = Math.min(p / stance, 1)
  const kick = sin(PI * swing)
  const flex = kick * (1 + 0.34 * cos(PI * swing))
  const travel = reach * (1 - 2 * t + 2 * smoothstep(swing, 0.04, 0.88) - 0.24 * sin(tau * swing))
  const roll = (0.61 + gait * 0.184) * flex + 0.24 * smoothstep(t, 0.79, 1) * (1 - swing)
  return [travel, lift * kick * (1 + 0.32 * cos(PI * swing)), roll, flex]
}

function placeLeg(leg, step, bounce, pitch) {
  const { joints, pivots, isFront } = leg
  const [[ay, az], [by, bz], [cy, cz], [dy, dz]] = pivots
  const [travel, lift, roll, flex] = step
  // Pivot the hoof around its toe during breakover, then solve knee / hock in the sagittal plane.
  const toe = 0.134
  const fy = ground + lift + (dy - ground) * cos(roll) + toe * sin(roll)
  const fz = dz + travel + toe * (1 - cos(roll)) + (dy - ground) * sin(roll)
  const y0 = ay + bounce - az * pitch
  const z0 = az + travel * 0.225
  const upper = travel * 1.03 + flex * (isFront ? -0.06 : 0.5)
  let y1 = y0 + (by - ay) * cos(upper) + (bz - az) * sin(upper)
  const z1 = z0 + (bz - az) * cos(upper) - (by - ay) * sin(upper)
  const a = hypot(cy - by, cz - bz),
    b = hypot(dy - cy, dz - cz)
  if (isFront) {
    const straight = fy + Math.sqrt(Math.max(0, (a + b) ** 2 - (fz - z1) ** 2))
    y1 = lerp(Math.max(y1, straight), y1, Math.min(1, flex * 1.7))
  }
  const dist = hypot(fy - y1, fz - z1)
  const angle =
    atan2(fz - z1, y1 - fy) +
    (isFront ? 1 : -1) * acos(clamp((dist * dist + a * a - b * b) / (2 * a * dist), -1, 1))
  const len = Math.max(a, (dist * a) / (a + b))
  const y2 = y1 - len * cos(angle),
    z2 = z1 + len * sin(angle)
  function set(i, y, z, angle) {
    const joint = joints[i]
    joint.position.y = (y - bounce) * cos(pitch) + z * sin(pitch)
    joint.position.z = z * cos(pitch) - (y - bounce) * sin(pitch)
    joint.rotation.x = angle - pitch
  }
  set(0, y0, z0, -upper)
  set(1, y1, z1, atan2(cz - bz, by - cy) - angle)
  set(2, y2, z2, atan2(dz - cz, cy - dy) - atan2(fz - z2, y2 - fy))
  set(3, fy, fz, roll)
}

export function animate(rig, time, cycle, blend, greeting) {
  const { root, neck, head, ears, legs, tail } = rig
  const [idle, walk, trot, run] = blend
  const phase = cycle * tau
  const breathe = sin(time * 1.95)
  const bounce =
    idle * 0.003 * breathe +
    walk * 0.012 * cos(2 * phase - 0.6) +
    trot * 0.044 * cos(2 * phase + 0.52) +
    run * 0.065 * cos(phase + 0.72)
  const pitch = walk * 0.018 * sin(2 * phase) + run * 0.105 * sin(phase - 0.45)
  root.position.y = bounce
  root.rotation.x = pitch
  root.scale.x = 1 + 0.009 * breathe
  legs.forEach((leg, i) => {
    const step = [0, 0, 0, 0]
    blend.forEach((weight, gait) => {
      if (weight > 1e-6) stride(leg, i, gait, cycle).forEach((x, j) => (step[j] += weight * x))
    })
    placeLeg(leg, step, bounce, pitch)
  })
  const nod = sin(PI * greeting) * sin(2.5 * PI * greeting + 0.45)
  neck.rotation.x =
    0.052 +
    idle * (0.036 * sin(time * 1.3) + 0.018 * sin(time * 2.3)) +
    walk * 0.075 * sin(2 * phase + 0.6) +
    trot * 0.03 * sin(2 * phase) +
    run * (0.22 + 0.12 * cos(phase)) +
    0.18 * nod
  neck.rotation.y = idle * (0.082 + 0.079 * sin(time * 0.73))
  head.rotation.x = 0.163 + 0.027 * cos(2.1 * time) + 0.2 * nod - walk * 0.048 * cos(2 * phase) - run * 0.29
  head.rotation.y = idle * (0.178 + 0.139 * sin(time * 0.86 + 0.65))
  ears.forEach((ear, i) => {
    const twitch = Math.pow(0.5 + 0.5 * sin(time * (i ? 2.1 : 2.6) + 4 * i), 14)
    ear.rotation.x =
      -0.29 - 0.49 * twitch + 0.075 * sin(phase * 2) * walk - 0.63 * run + 0.28 * sin(PI * greeting)
    ear.rotation.z = (i ? 1 : -1) * (0.085 + 0.45 * twitch)
  })
  const speed = 0.12 * walk + 0.34 * trot + 0.66 * run
  tail.forEach((joint, i) => {
    const lag = time * 3.35 - i * 0.48
    const swat = Math.pow(0.5 + 0.5 * sin(time * 1.57 - i * 0.26), 4)
    joint.rotation.z = (0.022 + 0.12 * swat) * sin(lag)
    joint.rotation.x =
      (i === 0 ? 0.13 + speed : -0.033 - 0.11 * speed) +
      0.033 * cos(lag) +
      speed * 0.125 * sin(phase - i * 0.63)
  })
}
