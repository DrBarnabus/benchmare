import * as T from './vendor/three.js'
import { createHorse } from './horse.js'
import { animate, gaits, ground } from './motion.js'

const canvas = document.querySelector('#viewer')
const status = document.querySelector('#status')
const scene = new T.Scene()
const camera = new T.PerspectiveCamera(30, 1, 0.025, 60)
const { PI, sin } = Math

function studioLights() {
  const w = 512,
    h = 256,
    pixels = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = i / w,
        v = j / h
      const box = (x, y, a, b) => Math.exp(-(((u - x) / a) ** 8 + ((v - y) / b) ** 8))
      const light =
        0.1 +
        0.14 * v +
        box(0.7, 0.71, 0.09, 0.12) * 4.5 +
        box(0.32, 0.65, 0.038, 0.16) * 6 +
        box(0.48, 0.84, 0.205, 0.07) * 4.5 +
        box(0.56, 0.51, 0.026, 0.085) * 1.8
      pixels.set([light, light * 0.96, light * 0.92, 1], (j * w + i) * 4)
    }
  scene.environment = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType)
  scene.environment.mapping = T.EquirectangularReflectionMapping
  scene.environment.needsUpdate = true
  const key = new T.DirectionalLight(0xfff6ec, 2.04)
  key.position.set(3, 5, 3.5)
  key.castShadow = true
  key.shadow.mapSize.set(512, 512)
  key.shadow.radius = 12
  key.shadow.blurSamples = 10
  Object.assign(key.shadow.camera, { left: -1.75, right: 1.75, top: 1.65, bottom: -1.65, near: 3, far: 12 })
  key.shadow.normalBias = 0.008
  key.shadow.bias = -0.0003
  const rim = new T.DirectionalLight(0xfff2da, 1.78)
  rim.position.set(-3, 2, -2)
  scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xcbb595, 0.43))
  const plane = new T.Mesh(
    new T.PlaneGeometry(18, 18),
    new T.ShadowMaterial({ color: 0x38291e, opacity: 0.15 }),
  )
  plane.rotation.x = -PI / 2
  plane.position.y = ground
  plane.receiveShadow = true
  scene.add(plane)
}

function groundShadows(rig) {
  const texture = document.createElement('canvas')
  texture.width = texture.height = 128
  const ctx = texture.getContext('2d')
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let i = 0; i <= 20; i++)
    gradient.addColorStop(i / 20, 'rgba(49,33,18,' + Math.exp(-6 * (i / 20) ** 2) + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(texture)
  map.colorSpace = T.SRGBColorSpace
  function shadow(x, z, width, length, opacity) {
    const blob = new T.Mesh(
      new T.PlaneGeometry(width, length),
      new T.MeshBasicMaterial({
        map,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    )
    blob.rotation.x = -PI / 2
    blob.position.set(x, ground + 0.001, z)
    scene.add(blob)
    return blob
  }
  shadow(-0.18, -0.28, 2.35, 4.55, 0.157)
  shadow(-0.02, -0.18, 1.24, 3.24, 0.134)
  const feet = rig.legs.map(() => [shadow(0, 0, 0.34, 0.51, 0.93), shadow(0, 0, 0.82, 1.22, 0.31)])
  const point = new T.Vector3()
  return () =>
    rig.legs.forEach(({ joints }, i) => {
      joints[3].localToWorld(point.set(0, -0.153, 0.078))
      feet[i].forEach((blob, j) => {
        blob.position.x = point.x
        blob.position.z = point.z
        const height = Math.max(0, point.y - ground)
        blob.material.opacity = j ? 0.33 * Math.exp(-7 * height) : 0.93 * Math.exp(-37 * height)
      })
    })
}

async function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.VSMShadowMap
  studioLights()
  const horse = await createHorse()
  scene.add(horse.group)
  const shadow = groundShadows(horse.rig)
  const controls = new T.OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.maxTargetRadius = 1.09
  controls.autoRotateSpeed = 1.5
  controls.dampingFactor = 0.1
  controls.minDistance = 1.5
  controls.maxDistance = 8
  controls.maxPolarAngle = PI * 0.5
  let dirty = true
  let framing
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const compact = w <= 840 && h > 500
    const offset = compact ? 46 : h <= 500 ? 19 : 9
    const height = Math.min(0.724 * h, h - (compact ? 244 : h <= 500 ? 96 : 198))
    framing = (0.25 * h) / Math.max(height, 120)
    camera.setViewOffset(w, h, 0, offset, w, h)
    dirty = true
  }
  resize()
  addEventListener('resize', resize)
  camera.position.set(3.42, 0.25, 1.57)
  controls.target.set(0, -0.087, 0)
  controls.update()
  controls.saveState()
  let gait = 0,
    cycle = 0,
    time = 0,
    playing = true,
    speed = 1,
    last = 0,
    greet = 2
  const blend = [1, 0, 0, 0]
  const ui = (id) => document.getElementById(id)
  const help = ui('guide').closest('dialog')
  ui('help').onclick = () => help.showModal()
  help.onclick = (e) => {
    const box = help.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      help.close()
  }
  ui('theme').onclick = () => {
    const dark = document.body.classList.toggle('dark')
    ui('theme').setAttribute('aria-pressed', dark)
    ui('theme').title = dark ? 'Light studio' : 'Dark studio'
  }
  const full = ui('fullscreen')
  full.hidden = !document.fullscreenEnabled
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      full.hidden = true
    }
  }
  document.onfullscreenchange = () => {
    full.title = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'
    full.setAttribute('aria-label', full.title)
  }
  function orbit(enabled) {
    controls.autoRotate = enabled
    ui('orbit').setAttribute('aria-pressed', enabled)
  }
  ui('orbit').onclick = () => orbit(!controls.autoRotate)
  controls.addEventListener('start', () => orbit(false))
  ui('reset').onclick = () => {
    orbit(false)
    controls.enableDamping = false
    controls.update()
    controls.reset()
    controls.enableDamping = true
  }
  function play(enabled) {
    playing = enabled
    const button = ui('play')
    button.classList.toggle('paused', !playing)
    button.title = playing ? 'Pause' : 'Play'
    button.setAttribute('aria-label', button.title)
  }
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  ui('play').onclick = () => play(!playing)
  ui('speed').onchange = (e) => (speed = Number(e.target.value))
  function choices(id, change) {
    const buttons = [...ui(id).children]
    buttons.forEach((button, index) => {
      button.onclick = () => {
        buttons.forEach((b) => b.setAttribute('aria-pressed', b === button))
        change(index, button)
      }
    })
  }
  choices('gaits', (index) => {
    gait = index
    play(true)
  })
  choices('swatches', (index, button) => {
    horse.setCoat(index)
    ui('colour').textContent = button.title
    dirty = true
  })

  function nod() {
    greet = 0
    play(true)
  }
  let down
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary && e.button === 0 ? new T.Vector2(e.clientX, e.clientY) : null
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || down.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return
    const ray = new T.Raycaster()
    ray.setFromCamera(
      { x: (2 * e.clientX) / canvas.clientWidth - 1, y: 1 - (2 * e.clientY) / canvas.clientHeight },
      camera,
    )
    horse.body.computeBoundingSphere()
    if (ray.intersectObject(horse.body, false).length) nod()
  })
  addEventListener('keydown', (e) => {
    if (help.open || e.altKey || e.metaKey || e.ctrlKey || e.target.tagName === 'SELECT') return
    const key = e.key
    if (key === ' ' || key === 'Enter') {
      if (e.target.tagName === 'BUTTON') return
      if (!e.repeat) key === ' ' ? play(!playing) : nod()
    } else if (key === 'r' || key === 'R') ui('reset').click()
    else if (/^[1-4]$/.test(key)) ui('gaits').children[Number(key) - 1].click()
    else if (['+', '=', '-'].includes(key)) {
      camera.position
        .sub(controls.target)
        .multiplyScalar(key === '-' ? 1.13 : 1 / 1.13)
        .add(controls.target)
    } else if (key.startsWith('Arrow')) {
      orbit(false)
      const polar = controls.getPolarAngle() + (key === 'ArrowUp' ? -0.09 : key === 'ArrowDown' ? 0.09 : 0)
      const angle =
        controls.getAzimuthalAngle() + (key === 'ArrowRight' ? 0.12 : key === 'ArrowLeft' ? -0.12 : 0)
      camera.position
        .setFromSphericalCoords(controls.getDistance(), T.MathUtils.clamp(polar, 0, PI / 2), angle)
        .add(controls.target)
    } else return
    e.preventDefault()
  })
  controls.addEventListener('change', () => (dirty = true))
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.085)
    last = now
    controls.target.y = Math.max(-0.72, controls.target.y)
    controls.update(dt)
    if (!playing && !dirty) return
    dirty = false
    if (playing) {
      const step = dt * speed
      time += step
      greet += step
      let hz = 0
      blend.forEach((w, i) => {
        blend[i] = T.MathUtils.damp(w, Number(gait === i), 10, step)
        hz += blend[i] * gaits[i].hz
      })
      cycle = (cycle + hz * step) % 1
    }
    const span = 0.33 + 0.024 * blend[1] + 0.045 * blend[2] + 0.115 * blend[3]
    camera.fov = (2 * Math.atan(Math.max(framing, span / camera.aspect)) * 180) / PI
    camera.updateProjectionMatrix()
    animate(horse.rig, time, cycle, blend, Math.min(1, greet / 1.45))
    const blink = 1 - 0.94 * Math.pow(0.5 + 0.5 * sin(time * 1.47 - 1.55), 320)
    horse.eyes.forEach((eye) => (eye.scale.y = blink))
    horse.wind.set(time, 0.13 * blend[1] + 0.37 * blend[2] + blend[3])
    shadow()
    renderer.render(scene, camera)
    if (!status.hidden) status.hidden = true
  })
}
start().catch((error) => {
  console.error(error)
  status.textContent = 'Unable to load the 3D viewer. Check that WebGL is enabled and reload.'
})
