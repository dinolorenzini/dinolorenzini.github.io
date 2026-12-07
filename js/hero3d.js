// The "DL" object in the hero.
// Two passes: the letters are drawn into an offscreen buffer that stores
// normals, light and depth; a second pass turns that into black outlines and
// ordered (Bayer) dots on yellow, like a cheap one-colour print.
import * as THREE from "three";

const H = 2.4;         // letter height
const T = 0.52;        // stroke thickness
const DEPTH = 0.7;     // extrusion depth
const WIDTH = 3.75;    // D + gap + L
const REST = -0.38;
const LIGHT = [-0.35, 0.55, 0.75]; // from the front-left    // resting turn, in radians
const TILT = 0.1;
const DIST = 9;
const FOV = 30;
const LINE = 1.75;     // outline width, CSS px
const CELL = 2;        // dither cell, CSS px

function letters() {
  const a = 0.75;
  const d = new THREE.Shape();
  d.moveTo(0, 0);
  d.lineTo(a, 0);
  d.absarc(a, H / 2, H / 2, -Math.PI / 2, Math.PI / 2, false);
  d.lineTo(0, H);
  d.lineTo(0, 0);
  const hole = new THREE.Path();
  hole.moveTo(T, T);
  hole.lineTo(T, H - T);
  hole.lineTo(a, H - T);
  hole.absarc(a, H / 2, H / 2 - T, Math.PI / 2, -Math.PI / 2, true);
  hole.lineTo(T, T);
  d.holes.push(hole);

  const x = 2.25, w = 1.5;
  const l = new THREE.Shape();
  l.moveTo(x, 0);
  l.lineTo(x + w, 0);
  l.lineTo(x + w, T);
  l.lineTo(x + T, T);
  l.lineTo(x + T, H);
  l.lineTo(x, H);
  l.lineTo(x, 0);

  const geo = new THREE.ExtrudeGeometry([d, l], { depth: DEPTH, bevelEnabled: false, curveSegments: 36 });
  geo.translate(-WIDTH / 2, -H / 2, -DEPTH / 2);
  return geo;
}

// Buffer layout (RGBA8):
//   rg = view-space normal, b = light (letters) or shadow (floor),
//   a  = 0 background, 0.2 floor, 0.4..1.0 letters with depth.
const objectMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uLight: { value: new THREE.Vector3(...LIGHT).normalize() } },
  vertexShader: /* glsl */`
    varying vec3 vN;
    varying vec3 vWN;
    varying float vDepth;
    void main() {
      vN = normalize(normalMatrix * normal);
      vWN = normalize(mat3(modelMatrix) * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uLight;
    varying vec3 vN;
    varying vec3 vWN;
    varying float vDepth;
    void main() {
      vec3 n = normalize(vN);
      float diff = max(dot(normalize(vWN), uLight), 0.0);
      float lum = 0.14 + 0.86 * diff;
      float d = clamp((vDepth - ${(DIST - 5).toFixed(1)}) / 10.0, 0.0, 1.0);
      gl_FragColor = vec4(n.xy * 0.5 + 0.5, lum, 0.4 + 0.6 * d);
    }`,
});

const floorMaterial = () => new THREE.ShaderMaterial({
  uniforms: {
    uInv: { value: new THREE.Matrix4() },
    uShift: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */`
    varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform mat4 uInv;
    uniform vec3 uShift;
    varying vec3 vWorld;
    float box(vec2 p, vec2 c, vec2 h) {
      vec2 q = abs(p - c) - h;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    }
    void main() {
      vec3 p = (uInv * vec4(vWorld - uShift, 1.0)).xyz;
      float sd = min(box(p.xz, vec2(-0.9, 0.0), vec2(0.97, ${(DEPTH / 2).toFixed(2)})),
                     box(p.xz, vec2(1.125, 0.0), vec2(0.75, ${(DEPTH / 2).toFixed(2)})));
      float s = 1.0 - smoothstep(-0.12, 0.85, sd);
      gl_FragColor = vec4(0.5, 0.5, s, 0.2);
    }`,
  side: THREE.DoubleSide,
});

const compositeMaterial = (tex) => new THREE.ShaderMaterial({
  uniforms: {
    tData: { value: tex },
    uTexel: { value: new THREE.Vector2() },
    uLine: { value: LINE },
    uCell: { value: CELL },
    uBg: { value: new THREE.Vector3(1, 230 / 255, 0) },
    uInk: { value: new THREE.Vector3(10 / 255, 10 / 255, 10 / 255) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tData;
    uniform vec2 uTexel;
    uniform float uLine;
    uniform float uCell;
    uniform vec3 uBg;
    uniform vec3 uInk;
    varying vec2 vUv;

    float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }

    bool isObj(vec4 s) { return s.a > 0.3; }

    void main() {
      vec4 c = texture2D(tData, vUv);
      float th = bayer8(gl_FragCoord.xy / uCell);
      float ink = 0.0;
      if (isObj(c)) {
        vec2 dirs[4];
        dirs[0] = vec2(1.0, 0.0); dirs[1] = vec2(-1.0, 0.0);
        dirs[2] = vec2(0.0, 1.0); dirs[3] = vec2(0.0, -1.0);
        for (int i = 0; i < 4; i++) {
          // silhouette: drawn on the inside, full width
          vec4 far = texture2D(tData, vUv + dirs[i] * uTexel * uLine);
          if (!isObj(far)) ink = 1.0;
          // creases and overlaps: half width on each side
          vec4 near = texture2D(tData, vUv + dirs[i] * uTexel * uLine * 0.5);
          if (isObj(near) && (distance(c.xy, near.xy) > 0.2 || abs(c.a - near.a) > 0.02)) ink = 1.0;
        }
        float tone = pow(1.0 - c.b, 1.3) * 0.94;
        if (th < tone) ink = 1.0;
      } else if (c.a > 0.1) {
        if (th < c.b * 0.5) ink = 1.0;
      }
      gl_FragColor = vec4(mix(uBg, uInk, ink), 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

export function initHero({ canvas, hero, stage, hint }) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);

  const rt = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    type: THREE.UnsignedByteType, depthBuffer: true,
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  const group = new THREE.Group();
  const objMat = objectMaterial();
  const mesh = new THREE.Mesh(letters(), objMat);
  group.add(mesh);
  group.rotation.x = TILT;
  scene.add(group);

  const floorMat = floorMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const post = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const comp = compositeMaterial(rt.texture);
  post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp));

  // state
  let rotY = reduce.matches ? REST : REST - 1.15;
  let vel = 0;
  let dragging = false;
  let lastX = 0;
  const light = new THREE.Vector3(...LIGHT).normalize();
  const lightTarget = light.clone();
  let visible = true;
  let raf = 0;
  let last = 0;
  let scale = 1;
  const tmp = new THREE.Matrix4();

  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    rt.setSize(bw, bh);
    comp.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    comp.uniforms.uLine.value = LINE * dpr;
    comp.uniforms.uCell.value = CELL * dpr;

    // Fit the letters inside the stage element, then shift the view so they sit on it.
    const c = canvas.getBoundingClientRect();
    const r = stage.getBoundingClientRect();
    const k = (2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / h; // world units per px
    scale = Math.max(0.2, Math.min((r.width * k) / (WIDTH * 1.12), (r.height * k) / (H * 1.5)));
    group.scale.setScalar(scale);
    floor.position.y = -(H / 2 + 0.02) * scale;

    const elev = 0.32 * DIST * 0.25;
    camera.position.set(0, elev, DIST);
    camera.lookAt(0, 0, 0);
    camera.aspect = w / h;
    // centred across the stage, resting on its bottom edge (so on phones it sits on the name)
    const need = (H * 1.5 * scale) / k;
    const cx = r.left - c.left + r.width / 2;
    const cy = r.top - c.top + r.height - need / 2 - need * 0.04;
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    camera.updateProjectionMatrix();
  }

  function draw() {
    group.rotation.y = rotY;
    group.updateMatrixWorld();
    objMat.uniforms.uLight.value.copy(light);
    floorMat.uniforms.uInv.value.copy(tmp.copy(group.matrixWorld).invert());
    floorMat.uniforms.uShift.value.set(-light.x * 0.55 * scale, 0, -light.z * 0.2 * scale);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(post, postCam);
  }

  function nearestRest() {
    const tau = Math.PI * 2;
    return REST + tau * Math.round((rotY - REST) / tau);
  }

  function step(t) {
    raf = 0;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 1 / 60);
    last = t;
    let moving = false;

    if (!dragging) {
      if (Math.abs(vel) > 0.0004) {
        rotY += vel;
        vel *= Math.pow(reduce.matches ? 0.8 : 0.94, dt * 60);
        moving = true;
      } else {
        vel = 0;
        const target = nearestRest();
        const diff = target - rotY;
        if (Math.abs(diff) > 0.0008) {
          rotY += diff * (1 - Math.pow(1 - 0.055, dt * 60));
          moving = true;
        } else rotY = target;
      }
    } else moving = true;

    const before = light.clone();
    light.lerp(lightTarget, 1 - Math.pow(1 - 0.12, dt * 60)).normalize();
    if (before.distanceToSquared(light) > 1e-7) moving = true;

    draw();
    if (moving && visible) raf = requestAnimationFrame(step);
    else last = 0;
  }

  function kick() {
    if (!raf && visible) raf = requestAnimationFrame(step);
  }

  // drag to turn
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    vel = 0;
    canvas.setPointerCapture(e.pointerId);
    hero.classList.add("is-dragging");
    kick();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    rotY += dx * 0.012;
    vel = dx * 0.012;
    kick();
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    hero.classList.remove("is-dragging");
    kick();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);

  // the light follows the pointer
  hero.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    const hr = hero.getBoundingClientRect();
    const nx = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / (hr.width * 0.5), -1, 1);
    const ny = THREE.MathUtils.clamp(((r.top + r.height / 2) - e.clientY) / (hr.height * 0.5), -1, 1);
    lightTarget.set(nx * 1.1, 0.55 + ny * 0.7, 0.75).normalize();
    kick();
  });
  hero.addEventListener("pointerleave", () => {
    lightTarget.set(...LIGHT).normalize();
    kick();
  });

  // only draw while on screen
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) kick();
  }).observe(hero);

  const ro = new ResizeObserver(() => { fit(); draw(); });
  ro.observe(canvas);
  ro.observe(stage);

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    hero.classList.remove("has-3d");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    fit(); draw();
    hero.classList.add("has-3d");
  });

  fit();
  draw();
  hero.classList.add("has-3d");
  kick();

  return { renderer, draw, fit };
}
