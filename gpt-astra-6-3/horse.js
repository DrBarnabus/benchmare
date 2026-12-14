import * as T from './vendor/three.js'
import { readRig } from './motion.js'

const { sin, cos, PI } = Math
const { lerp, smoothstep } = T.MathUtils
const random = () => T.MathUtils.seededRandom()

function coatMaterial(source, coat) {
  const pixels = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < pixels.length; i++) pixels[i] = random() * 256
  const grain = new T.DataTexture(pixels, 256, 256)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.generateMipmaps = true
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.magFilter = T.LinearFilter
  grain.needsUpdate = true
  const material = new T.MeshStandardMaterial({
    map: source.map,
    normalMap: source.normalMap,
    normalScale: new T.Vector2(0.56, 0.56),
    roughness: 0.448,
    envMapIntensity: 0.52,
  })
  material.map.anisotropy = 4
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coat = coat
    shader.uniforms.grain = { value: grain }
    // Use rest-space coordinates so markings and fur stay attached through every pose.
    shader.vertexShader =
      'varying vec3 rest;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrest = position;')
    shader.fragmentShader =
      'varying vec3 rest; uniform int coat; uniform sampler2D grain;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      vec3 p = rest;
      vec2 uvFur = vec2(p.z+p.x*.68,p.y+p.x*.46);
      vec3 broad = texture2D(grain,uvFur*.096).rgb-.5;
      vec3 detail = texture2D(grain,uvFur*.43).rgb-.5;
      float fur = texture2D(grain,uvFur*vec2(1.7,5.)+broad.rg*.009).r-.5;
      float fleck = broad.r*.12+detail.g*.16+fur*.34;
      vec3 tex = diffuseColor.rgb;
      float mask = smoothstep(.005,.13,tex.r-tex.g*1.25);
      float luminance = dot(tex,vec3(.55,.35,.1));
      vec3 color = tex*vec3(.262,.185,.119);
      if(coat==1) color = tex*vec3(.58,.427,.24);
      if(coat==2) color = vec3(.053,.054,.058)*luminance;
      if(coat==3) color = vec3(1.32,2.2,2.25)*vec3(tex.r,tex.g,tex.b);
      if(coat==4) color = vec3(.76,.73,.69)*pow(luminance,.62)*(1.+broad.b*.23);
      vec3 points = tex*.58;
      if(coat==1) points *= vec3(3.8,1.52,1.15);
      if(coat==2 || coat==4) points = vec3(luminance*.154);
      if(coat==3) {
        points *= vec3(5.,4.,2.65);
        float mane = smoothstep(.22,.43,p.y)*(1.-smoothstep(.59,.69,p.z));
        points += vec3(.162,.094,.031)*max(mane, smoothstep(.75,.81,-p.z));
      }
      vec3 base = mix(points,color,mask);
      float edge = detail.r*.015+fur*.009+broad.g*.044;
      float sock = p.z>0. ? (p.x>0.?-.605:-.89) : (p.x>0.?-.87:-.552);
      float white = smoothstep(-.004,.004,sock+edge-p.y)*smoothstep(-.824,-.804,p.y);
      float blaze = smoothstep(.48,.84,tex.g);
      base = mix(base, vec3(.545,.52,.462)*(.92+detail.b*.09),max(white,blaze));
      float hoof = 1.-smoothstep(-.82,-.803,p.y+.002*detail.g);
      base = mix(base,vec3(.052,.04,.033)*(.6+.6*smoothstep(-.876,-.815,p.y)+detail.r*.16),hoof);
      float inner = smoothstep(.06,.18,abs(p.x))*.56+.44;
      float ao = mix(inner,1.,smoothstep(-.35,.12,p.y));
      float nostril = length((vec3(abs(p.x),p.yz)-vec3(.042,.497,.91))/vec3(.018,.036,.033));
      ao *= .16+.84*smoothstep(.41,1.18,nostril);
      diffuseColor.rgb = base*ao*(1.+fleck);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor += fleck*.24+.115*(1.-mask)+hoof*.06;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      outgoingLight = min(outgoingLight,vec3(.45)) + .49*(1.-exp(-max(outgoingLight-.45,vec3(0.))*2.));
      #include <opaque_fragment>
      `,
        )
  }
  return material
}

// Tapered ribbons. Each lock follows a shared guide with smaller, independent flyaways.
function groom(rig, wind) {
  const positions = [],
    colors = [],
    indices = [],
    weights = [],
    tips = []
  const segments = 14
  function lock(points, count, spread, width, region) {
    const path = new T.CatmullRomCurve3(points.map((a) => new T.Vector3(...a)))
    const guide = path.getPoints(segments)
    const tone = 0.52 + random() * 0.94
    for (let k = 0; k < count; k++) {
      const angle = random() * 2 * PI,
        length = 0.8 + 0.25 * random()
      const offset = spread * (0.14 + random()) * (k === 0 ? 2.25 : 1)
      const size = width * (0.36 + random()) * (k === 0 ? 0.3 : 1)
      const start = positions.length / 3
      const shade = tone * (0.35 + 1.5 * random())
      const twist = random() * PI
      for (let j = 0; j <= segments; j++) {
        const t = j / segments
        const v = guide[j].clone().lerp(guide[0], (1 - length) * t)
        const wave = angle + t * 6.5
        v.x += offset * (cos(wave) + 0.45 * sin(t * 12 + angle))
        v.z += offset * sin(wave)
        v.y += offset * 0.6 * cos(wave)
        const w = size * (1 - t * t)
        const dx = sin(twist + t) * w,
          dz = cos(twist + t) * w
        positions.push(v.x - dx, v.y, v.z - dz, v.x + dx, v.y, v.z + dz)
        const c = shade * (0.58 + t * 0.42)
        colors.push(c, c, c, c, c, c)
        const parts =
          region === 'tail'
            ? rig.tailWeights(v.y)
            : region === 'forelock'
              ? [[rig.head, 1]]
              : rig.neckWeights(v.y, v.z)
        weights.push(parts, parts)
        const tip = t * t * (region === 'mane' ? 1 : 0.19)
        tips.push(tip, tip)
        if (j) {
          const a = start + 2 * j
          indices.push(a - 2, a - 1, a, a, a - 1, a + 1)
        }
      }
    }
  }
  const crest = [
    [0.61, 0.804],
    [0.54, 0.792],
    [0.47, 0.765],
    [0.39, 0.715],
    [0.315, 0.648],
    [0.24, 0.538],
    [0.16, 0.45],
    [0.08, 0.376],
  ]
  for (let i = 0; i < 105; i++) {
    const t = i / 105,
      u = t * 6.8,
      a = Math.floor(u)
    const [z, y] = crest[a].map((v, j) => lerp(v, crest[a + 1][j], u - a))
    const s = i % 4 === 0 ? -1 : 1,
      r = 0.008 * random()
    const h = (0.256 + 0.123 * random()) * (1 - 0.4 * t * t)
    const slope = 0.06 + 0.022 * t + 0.07 * random()
    const x = 0.1 + 0.055 * t + r
    const curl = 0.024 * sin(37 * t) + 0.015 * cos(53 * t)
    lock(
      [
        [0, y - 0.018, z],
        [0.063 * s, y + 0.006 + r - t * 0.02, z - 0.018],
        [x * s, y - 0.06 - t * 0.027, z - slope * 0.31],
        [(x + 0.02) * s, y - h * 0.58, z - slope * 0.64 + curl],
        [(x + 0.016 + random() * 0.021) * s, y - h, z - slope - curl * 0.56],
      ],
      12,
      0.014,
      0.0034,
      'mane',
    )
  }
  for (let i = 0; i < 48; i++) {
    const x = 0.132 * (random() - 0.5),
      s = x > 0 ? 1 : -1
    lock(
      [
        [x, 0.785, 0.678],
        [x, 0.798, 0.715],
        [x * 1.1 + 0.009, 0.76, 0.77 - Math.abs(x) * 0.3],
        [x + 0.02 + s * 0.02, 0.636 + random() * 0.085, 0.822 - Math.abs(x) * 0.96],
      ],
      8,
      0.008,
      0.0022,
      'forelock',
    )
  }
  for (let i = 0; i < 94; i++) {
    const a = i * 2.4,
      x = 0.093 * cos(a),
      z = 0.085 * sin(a)
    const l = 0.555 + 0.236 * random()
    lock(
      [
        [0, 0.214, -0.778],
        [x * 0.62, 0.128, -0.845 + z * 0.68],
        [x, 0.014, -0.86 + z],
        [x, -0.22, -0.848 + z],
        [x * 0.75 + 0.016, -0.43, -0.882 + z * 0.89],
        [x * 0.46 - 0.019, -l, -0.925 + z * 0.72 + 0.03 * cos(4 * a)],
      ],
      10,
      0.014,
      0.0029,
      'tail',
    )
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.84,
    envMapIntensity: 0.115,
  })
  g.setAttribute('tip', new T.Float32BufferAttribute(tips, 1))
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wind = { value: wind }
    shader.vertexShader =
      'attribute float tip; uniform vec2 wind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float wave = sin(wind.x*6. + position.z*28. + position.y*18.);
      transformed.z += tip*(.009*wave-wind.y*.11);
      transformed.y += tip*wind.y*(.074+.035*wave);
      transformed.x += tip*sin(wind.x*3. + position.y*20.)*(.01+.018*wind.y);
    `,
      )
  }
  return rig.bindHair(g, mat, weights)
}

function face(head) {
  const eyes = []
  const black = new T.MeshStandardMaterial({ color: 0x130e0b, roughness: 0.68 })
  const cornea = new T.MeshStandardMaterial({ color: 0x190e07, roughness: 0.115, envMapIntensity: 1.55 })
  const sphere = new T.SphereGeometry(1, 32, 20)
  function oval(parent, mat, x, y, z, a, b, c) {
    const obj = new T.Mesh(sphere, mat)
    obj.position.set(x, y, z)
    obj.scale.set(a, b, c)
    parent.add(obj)
    return obj
  }
  for (const side of [1, -1]) {
    const eye = new T.Group()
    eye.position.set(0.086 * side, 0.026, 0.12)
    eye.rotation.y = -0.64 * side
    eye.rotation.x = 0.23
    head.add(eye)
    eyes.push(eye)
    oval(eye, black, 0, 0, 0, 0.013, 0.016, 0.024)
    oval(eye, cornea, 0.006 * side, 0, 0, 0.009, 0.012, 0.019)
    oval(
      eye,
      new T.MeshBasicMaterial({ color: 0xfff8e5 }),
      0.0145 * side,
      0.005,
      0.003,
      0.0018,
      0.0018,
      0.003,
    )
    const lid = new T.CatmullRomCurve3(
      [
        [-0.002, -0.002, -0.026],
        [0.01, 0.011, -0.014],
        [0.012, 0.013, 0],
        [0.01, 0.009, 0.013],
        [-0.002, -0.003, 0.026],
      ].map(([x, y, z]) => new T.Vector3(x * side, y, z)),
    )
    eye.add(new T.Mesh(new T.TubeGeometry(lid, 16, 0.0035, 6), black))
    const path = new T.CatmullRomCurve3(
      [
        [0.043, 0.45, 0.913],
        [0.052, 0.443, 0.894],
        [0.053, 0.44, 0.867],
        [0.049, 0.445, 0.846],
        [0.042, 0.453, 0.833],
      ].map(([x, y, z]) => new T.Vector3(x * side, y - 0.635, z - 0.61)),
    )
    head.add(new T.Mesh(new T.TubeGeometry(path, 20, 0.0019, 6), black))
  }
  return eyes
}

export async function createHorse() {
  // Base mesh: Mint Brown Horse, CC0, https://mint.gg/free-3d-models/brown-horse
  const gltf = await new T.GLTFLoader().loadAsync(new URL('horse.glb', import.meta.url).href)
  const body = gltf.scene.getObjectByProperty('isSkinnedMesh', true)
  T.MathUtils.seededRandom(521)
  const coat = { value: 0 }
  const rig = readRig(body)
  body.material = coatMaterial(body.material, coat)
  body.frustumCulled = false
  body.castShadow = body.receiveShadow = true
  const wind = new T.Vector2()
  const hair = groom(rig, wind)
  const eyes = face(rig.head)
  const group = new T.Group()
  group.scale.z = 1.084
  group.add(rig.root, body, hair)
  function setCoat(i) {
    coat.value = i
    hair.material.color.setHex([0x181210, 0x572c1b, 0x101012, 0xc0a074, 0x484342][i])
  }
  setCoat(0)
  return { group, rig, body, eyes, wind, setCoat }
}
