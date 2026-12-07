// WebGL scene: a liquid shader blob in the hero that dissolves into a particle field.
// The particles morph into a different shape for every section as you scroll.
import * as THREE from "three";
import { THEMES, currentThemeKey } from "./themes.js";
import { motionPaused } from "./motion.js";

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Ashima simplex noise (MIT) ---------- */
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

/* ---------- particle shape generators (each returns Float32Array N*3) ---------- */
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

function shapeSphere(N, R) {
  const a = new Float32Array(N * 3);
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = g * i;
    const rr = R * (1 + gauss() * 0.02);
    a.set([Math.cos(th) * r * rr, y * rr, Math.sin(th) * r * rr], i * 3);
  }
  return shuffle(a, N);
}
function fromGeometry(N, geo, jitter = 0.02) {
  const pos = geo.attributes.position;
  const a = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const j = Math.floor(Math.random() * pos.count);
    a.set([pos.getX(j) + gauss() * jitter, pos.getY(j) + gauss() * jitter, pos.getZ(j) + gauss() * jitter], i * 3);
  }
  geo.dispose();
  return a;
}
function shapeGalaxy(N) {
  const a = new Float32Array(N * 3);
  const arms = 3, R = 3.6;
  const tilt = -1.05, ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = 0; i < N; i++) {
    const r = Math.pow(Math.random(), 1.6) * R;
    const arm = (i % arms) / arms * Math.PI * 2;
    const ang = arm + r * 1.35 + gauss() * (0.35 - r * 0.05);
    const x = Math.cos(ang) * r + gauss() * 0.12;
    const z = Math.sin(ang) * r + gauss() * 0.12;
    const y = gauss() * 0.22 * (1 - r / R) + gauss() * 0.03;
    a.set([x, y * ct - z * st, y * st + z * ct], i * 3);
  }
  return a;
}
function shapeWave(N) {
  const a = new Float32Array(N * 3);
  const side = Math.ceil(Math.sqrt(N * 2.2));
  const rows = Math.ceil(N / side);
  const tilt = 0.55, ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = 0; i < N; i++) {
    const u = (i % side) / (side - 1), v = Math.floor(i / side) / Math.max(rows - 1, 1);
    const x = (u - 0.5) * 9, z = (v - 0.5) * 4.6;
    const y = Math.sin(x * 1.1) * 0.35 + Math.cos(z * 1.6 + x * 0.5) * 0.25;
    a.set([x, y * ct - z * st - 0.4, y * st + z * ct], i * 3);
  }
  return a;
}
function shapeText(N, text, width) {
  const c = document.createElement("canvas");
  const W = 600, H = 260;
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.textAlign = "center"; g.textBaseline = "middle";
  let size = 230;
  g.font = `900 ${size}px Inter, system-ui, sans-serif`;
  while (g.measureText(text).width > W * 0.92 && size > 60) { size -= 10; g.font = `900 ${size}px Inter, system-ui, sans-serif`; }
  g.fillText(text, W / 2, H / 2 + 6);
  const img = g.getImageData(0, 0, W, H).data;
  const pts = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (img[(y * W + x) * 4 + 3] > 128) pts.push(x, y);
  const a = new Float32Array(N * 3);
  const s = width / W;
  for (let i = 0; i < N; i++) {
    const j = Math.floor(Math.random() * (pts.length / 2)) * 2;
    a.set([(pts[j] - W / 2 + rand(-1, 1)) * s, -(pts[j + 1] - H / 2 + rand(-1, 1)) * s, gauss() * 0.18], i * 3);
  }
  return a;
}
function shuffle(a, N) {
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    for (let k = 0; k < 3; k++) { const t = a[i * 3 + k]; a[i * 3 + k] = a[j * 3 + k]; a[j * 3 + k] = t; }
  }
  return a;
}

/* =================================================================== */
export function initScene(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    canvas.style.background = "radial-gradient(60% 60% at 70% 40%, rgba(122,162,255,.22), transparent 70%), #060608";
    return { ready: Promise.resolve(), pulse() {}, setParty() {} };
  }
  const isMobileDevice = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
  let pr = Math.min(devicePixelRatio, isMobileDevice ? 1.5 : 1.75);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x060608, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 8);

  const theme = THEMES[currentThemeKey()];
  const colA1 = new THREE.Color(theme.a1), colA2 = new THREE.Color(theme.a2), colA3 = new THREE.Color(theme.a3);
  const tgtA1 = colA1.clone(), tgtA2 = colA2.clone(), tgtA3 = colA3.clone();
  window.addEventListener("dl:theme", (e) => { tgtA1.set(e.detail.a1); tgtA2.set(e.detail.a2); tgtA3.set(e.detail.a3); });

  const shared = { uTime: { value: 0 }, uA1: { value: colA1 }, uA2: { value: colA2 }, uA3: { value: colA3 } };

  /* ---------------- blob ---------------- */
  const blobU = {
    ...shared,
    uAmp: { value: 0.22 }, uFreq: { value: 0.75 }, uHover: { value: 0 },
    uMouse: { value: new THREE.Vector3(10, 10, 10) }, uFade: { value: 1 },
  };
  const blobMat = new THREE.ShaderMaterial({
    uniforms: blobU, transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime, uAmp, uFreq, uHover; uniform vec3 uMouse;
      varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
      ${NOISE}
      float disp(vec3 p){
        float t = uTime * 0.25;
        float n = snoise(p * uFreq + vec3(t, t * 0.6, -t * 0.4));
        n += 0.18 * snoise(p * uFreq * 2.1 - vec3(t * 0.8));
        float m = smoothstep(1.6, 0.0, distance(normalize(p), normalize(uMouse))) * uHover;
        return n * (uAmp + uHover * 0.06) + m * 0.22;
      }
      void main(){
        vec3 p = position; vec3 n = normalize(normal);
        float d = disp(p);
        vec3 displaced = p + n * d;
        vec3 tangent = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0)));
        vec3 bitangent = normalize(cross(n, tangent));
        float e = 0.01;
        vec3 pA = p + tangent * e;   pA += normalize(pA) * disp(pA);
        vec3 pB = p + bitangent * e; pB += normalize(pB) * disp(pB);
        vec3 nn = normalize(cross(pA - displaced, pB - displaced));
        if (dot(nn, n) < 0.0) nn = -nn;
        vD = d; vPos = displaced;
        vN = normalize(normalMatrix * nn);
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uA1, uA2, uA3; uniform float uTime, uFade;
      varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
      void main(){
        vec3 n = normalize(vN);
        float fres = pow(1.0 - max(dot(n, vView), 0.0), 2.4);
        float band = 0.5 + 0.5 * sin(dot(n, vec3(1.2, 0.8, 0.4)) * 3.0 + vD * 6.0 + uTime * 0.3);
        vec3 iri = mix(mix(uA1, uA2, band), uA3, smoothstep(0.55, 1.0, fres));
        vec3 L = normalize(vec3(-0.6, 0.8, 0.7));
        float diff = max(dot(n, L), 0.0);
        float spec = pow(max(dot(n, normalize(L + vView)), 0.0), 60.0);
        vec3 col = vec3(0.03, 0.03, 0.045) + iri * (0.18 + 0.55 * diff) * 0.55;
        col += iri * fres * 1.15 + spec * 0.9;
        col += iri * smoothstep(0.92, 1.0, abs(sin(vPos.y * 18.0 + vD * 10.0))) * 0.06;
        gl_FragColor = vec4(col, uFade);
        #include <colorspace_fragment>
      }`,
  });
  const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, isMobileDevice ? 40 : 64), blobMat);
  const hero = new THREE.Group();
  hero.add(blob);
  scene.add(hero);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false });
  const rings = [[2.25, 1.1, 0.2], [2.7, -0.5, 0.9]].map(([r, rx, ry]) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 8, 220), ringMat);
    m.rotation.set(rx, ry, 0); hero.add(m); return m;
  });
  const satMat = new THREE.MeshBasicMaterial({ color: colA3, transparent: true });
  const sat = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 24), satMat);
  rings[0].add(sat);

  /* ---------------- morphing particles ---------------- */
  const N = isMobileDevice ? 7000 : 14000;
  const shapes = {};
  shapes.hero = shapeSphere(N, 1.35);
  shapes.about = fromGeometry(N, new THREE.TorusKnotGeometry(1.35, 0.42, 320, 48, 2, 3), 0.03);
  shapes.projects = shapeGalaxy(N);
  shapes.arcade = shapeWave(N);
  shapes.contact = fromGeometry(N, new THREE.TorusGeometry(2.6, 0.55, 64, 220), 0.06);
  // text shapes are (re)built once fonts are ready
  const buildText = () => {
    shapes.skills = shapeText(N, "{ }", isMobileDevice ? 4.2 : 6);
    shapes.live = shapeText(N, "DL", isMobileDevice ? 4.2 : 6.2);
  };
  buildText();

  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) seeds[i] = Math.random();
  const pGeo = new THREE.BufferGeometry();
  const fromAttr = new THREE.BufferAttribute(new Float32Array(shapes.hero), 3);
  const toAttr = new THREE.BufferAttribute(new Float32Array(shapes.about), 3);
  pGeo.setAttribute("position", fromAttr);
  pGeo.setAttribute("aTo", toAttr);
  pGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);

  const pU = {
    ...shared,
    uMix: { value: 0 }, uAlpha: { value: 0 }, uPR: { value: pr }, uSize: { value: isMobileDevice ? 1.25 : 1 },
    uMouse: { value: new THREE.Vector3(99, 99, 0) }, uScatter: { value: 0 },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aTo; attribute float aSeed;
      uniform float uTime, uMix, uPR, uSize, uScatter; uniform vec3 uMouse;
      uniform vec3 uA1, uA2, uA3;
      varying vec3 vCol; varying float vA;
      ${NOISE}
      void main(){
        float m = smoothstep(0.0, 1.0, clamp(uMix * 1.5 - aSeed * 0.5, 0.0, 1.0));
        vec3 p = mix(position, aTo, m);
        // swirl mid-transition + gentle idle drift
        float mid = sin(m * 3.14159);
        vec3 nz = vec3(snoise(p * 0.5 + uTime * 0.15), snoise(p * 0.5 + 17.0 + uTime * 0.15), snoise(p * 0.5 + 31.0 - uTime * 0.15));
        p += nz * (0.04 + mid * 0.9 + uScatter * 1.2);
        vec4 world = modelMatrix * vec4(p, 1.0);
        // cursor repulsion (in world space, on the xy plane)
        vec2 dir = world.xy - uMouse.xy;
        float d = length(dir);
        world.xy += normalize(dir + 1e-4) * (1.0 - smoothstep(0.0, 1.3, d)) * 0.55;
        vec4 mv = viewMatrix * world;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.2 + aSeed * 1.8) * uSize * uPR * (9.0 / -mv.z);
        float h = fract(aSeed * 3.17 + p.x * 0.08 + p.y * 0.05);
        vCol = h < 0.5 ? mix(uA1, uA2, h * 2.0) : mix(uA2, uA3, (h - 0.5) * 2.0);
        vA = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed * 2.0) + aSeed * 60.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha; varying vec3 vCol; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vCol * 1.15, a * vA * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  const pGroup = new THREE.Group();
  pGroup.add(points);
  scene.add(pGroup);

  /* ---------------- star field ---------------- */
  const S = isMobileDevice ? 900 : 1800;
  const sPos = new Float32Array(S * 3), sSeed = new Float32Array(S);
  for (let i = 0; i < S; i++) {
    const r = rand(5, 20), th = rand(0, Math.PI * 2), ph = Math.acos(rand(-1, 1));
    sPos.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph) - 5], i * 3);
    sSeed[i] = Math.random();
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute("aSeed", new THREE.BufferAttribute(sSeed, 1));
  const stars = new THREE.Points(sGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime, uPR: pU.uPR, uWarp: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uPR, uWarp; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aSeed * 2.0) * uPR * (8.0 / -mv.z) * (1.0 + uWarp * 1.5);
        vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.6 + aSeed * 1.6) + aSeed * 40.0));
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.85,0.88,1.0), smoothstep(0.5,0.0,d) * vA * 0.8); }`,
  }));
  scene.add(stars);

  /* ---------------- section anchors ---------------- */
  const order = ["hero", "about", "projects", "skills", "arcade", "live", "contact"];
  let anchors = [];
  let isMobile = innerWidth < 760;
  // where the particle group sits for each section (desktop / mobile)
  const place = (key) => {
    const d = {
      hero: [0, 0, 0, 0.86], about: [2.4, 0, -0.5, 1], projects: [0, 0.2, -1.5, 1], skills: [0, 0, -2.5, 1.1],
      arcade: [0, -0.4, -2, 1], live: [0, 0.2, -2, 1], contact: [0, 0, -1, 1],
    }[key];
    if (isMobile) return [0, key === "about" ? 0.8 : 0, d[2] - 1, d[3] * 0.75];
    return d;
  };
  function measure() {
    anchors = order.map((id) => {
      const el = document.querySelector(`[data-scene="${id}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const top = r.top + scrollY;
      return { id, at: id === "hero" ? 0 : Math.max(0, top + Math.min(r.height, innerHeight) / 2 - innerHeight / 2) };
    }).filter(Boolean);
  }

  /* ---------------- interaction ---------------- */
  const pointer = new THREE.Vector2(0, 0), pSmooth = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const hit = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 16), new THREE.MeshBasicMaterial({ visible: false }));
  hero.add(hit);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const mouseWorld = new THREE.Vector3(99, 99, 0);
  let pointerActive = false;
  let dragging = false, lastX = 0, lastY = 0, hovering = false, dragDist = 0, spun = false, clicks = 0, gyro = false;
  const rot = new THREE.Vector2(0.2, 0), rotVel = new THREE.Vector2();

  addEventListener("pointermove", (e) => {
    if (gyro && e.pointerType === "touch") return;
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pointerActive = true;
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      dragDist += Math.abs(dx) + Math.abs(dy);
      if (dragDist > 120 && !spun) { spun = true; dispatchEvent(new CustomEvent("dl:spin")); }
      rotVel.set(dy * 0.0035, dx * 0.0035);
      rot.x += dy * 0.006; rot.y += dx * 0.006;
      lastX = e.clientX; lastY = e.clientY;
    }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { pointerActive = false; });
  let downHit = false;
  canvas.addEventListener("pointerdown", (e) => {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    downHit = blob.visible && ray.intersectObject(hit).length > 0;
    if (!downHit) return;
    dragging = true; lastX = e.clientX; lastY = e.clientY; dragDist = 0;
    document.documentElement.classList.add("is-dragging");
  });
  const stopDrag = () => { dragging = false; document.documentElement.classList.remove("is-dragging"); };
  addEventListener("pointerup", stopDrag); addEventListener("pointercancel", stopDrag);
  let pulse = 0, party = 0;
  canvas.addEventListener("click", () => {
    if (!downHit) return;
    pulse = 1;
    if (++clicks === 5) dispatchEvent(new CustomEvent("dl:pulse5"));
  });

  // phone tilt → parallax (iOS asks permission on the first tap of the 3D scene)
  const onOrient = (e) => {
    if (e.gamma == null) return;
    gyro = true;
    pointer.set(THREE.MathUtils.clamp(e.gamma / 25, -1, 1), THREE.MathUtils.clamp(-(e.beta - 50) / 25, -1, 1));
  };
  if (matchMedia("(pointer: coarse)").matches && "DeviceOrientationEvent" in window) {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      canvas.addEventListener("click", () => {
        DeviceOrientationEvent.requestPermission().then((p) => { if (p === "granted") addEventListener("deviceorientation", onOrient); }).catch(() => {});
      }, { once: true });
    } else addEventListener("deviceorientation", onOrient);
  }

  /* ---------------- resize / scroll ---------------- */
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    isMobile = innerWidth < 760;
    measure();
  }
  addEventListener("resize", resize);
  new ResizeObserver(() => measure()).observe(document.body);
  resize();

  let sy = scrollY, sySmooth = scrollY, vel = 0;
  addEventListener("scroll", () => { sy = scrollY; }, { passive: true });

  /* ---------------- per-frame state ---------------- */
  let curPair = -1, spinY = 0;
  const FLAT = { skills: 1, live: 1, contact: 1 };
  const gPos = new THREE.Vector3(), gTarget = new THREE.Vector3();
  let gScale = 1;
  const coordsEl = document.getElementById("coords");
  const clock = new THREE.Clock();
  let tAcc = 0;
  let frames = 0, slowFrames = 0;
  let resolveReady;
  const ready = new Promise((r) => (resolveReady = r));

  function setPair(i) {
    if (i === curPair) return;
    curPair = i;
    const a = anchors[i]?.id, b = anchors[Math.min(i + 1, anchors.length - 1)]?.id;
    fromAttr.array.set(shapes[a]); fromAttr.needsUpdate = true;
    toAttr.array.set(shapes[b]); toAttr.needsUpdate = true;
  }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const paused = motionPaused();
    const mdt = paused ? 0 : dt;
    tAcc += mdt;
    const t = tAcc;
    shared.uTime.value = reduceMotion ? t * 0.15 : t;

    // colors ease toward theme
    colA1.lerp(tgtA1, 0.06); colA2.lerp(tgtA2, 0.06); colA3.lerp(tgtA3, 0.06);

    // party mode: cycle hues
    if (party > 0) {
      party -= dt;
      const h = (t * 0.6) % 1;
      tgtA1.setHSL(h, 0.9, 0.65); tgtA2.setHSL((h + 0.33) % 1, 0.9, 0.65); tgtA3.setHSL((h + 0.66) % 1, 0.9, 0.65);
      if (party <= 0) { const th = THEMES[currentThemeKey()]; tgtA1.set(th.a1); tgtA2.set(th.a2); tgtA3.set(th.a3); }
    }

    // scroll smoothing + velocity (used for warp)
    const prev = sySmooth;
    sySmooth += (sy - sySmooth) * 0.1;
    vel += ((sySmooth - prev) / Math.max(dt, 0.001) / 3000 - vel) * 0.1;
    stars.material.uniforms.uWarp.value = Math.min(Math.abs(vel), 1.5);

    // which two sections are we between?
    let i = 0;
    while (i < anchors.length - 1 && sySmooth >= anchors[i + 1].at) i++;
    const a = anchors[i], b = anchors[Math.min(i + 1, anchors.length - 1)];
    let f = b && b.at > a.at ? (sySmooth - a.at) / (b.at - a.at) : 0;
    f = Math.min(Math.max(f, 0), 1);
    const mix = THREE.MathUtils.smoothstep(f, 0.2, 0.8);
    setPair(i);
    pU.uMix.value = mix;

    // group transform interpolated between section placements
    const pa = place(a.id), pb = place(b.id);
    gTarget.set(THREE.MathUtils.lerp(pa[0], pb[0], mix), THREE.MathUtils.lerp(pa[1], pb[1], mix), THREE.MathUtils.lerp(pa[2], pb[2], mix));
    const sTarget = THREE.MathUtils.lerp(pa[3], pb[3], mix);

    // hero blob placement
    const heroX = isMobile ? 0.1 : 2.15, heroY = isMobile ? 1.35 : 0.05, heroS = isMobile ? 0.58 : 0.86;
    const heroP = Math.min(sySmooth / innerHeight, 1.5);
    const blobVis = 1 - THREE.MathUtils.smoothstep(heroP, 0.12, 0.55);
    if (a.id === "hero") {
      // particles start exactly where the blob is
      gTarget.x = THREE.MathUtils.lerp(heroX, gTarget.x, mix);
      gTarget.y = THREE.MathUtils.lerp(heroY, gTarget.y, mix);
    }
    gPos.lerp(gTarget, 0.08);
    gScale += ((a.id === "hero" ? THREE.MathUtils.lerp(heroS, sTarget, mix) : sTarget) - gScale) * 0.08;
    pGroup.position.copy(gPos);
    pGroup.scale.setScalar(gScale);
    // flat shapes (text, portal) face the camera with a gentle sway; 3D shapes spin
    if (FLAT[mix < 0.5 ? a.id : b.id]) {
      let d = Math.sin(t * 0.4) * 0.22 - spinY;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      spinY += d * 0.05;
    } else spinY += mdt * 0.12 * (reduceMotion ? 0.2 : 1);
    pGroup.rotation.y = spinY;
    pGroup.rotation.x = pSmooth.y * -0.15;
    pU.uAlpha.value = THREE.MathUtils.lerp(pU.uAlpha.value, (1 - blobVis) * (isMobile ? 0.7 : 0.85), 0.15);
    pU.uScatter.value = Math.max(0, pU.uScatter.value - dt * 1.5);

    // blob
    pSmooth.lerp(pointer, 0.06);
    blob.visible = blobVis > 0.01;
    blobU.uFade.value = blobVis;
    ringMat.opacity = 0.14 * blobVis;
    satMat.opacity = blobVis;
    if (blob.visible) {
      ray.setFromCamera(pointer, camera);
      const h = pointerActive ? ray.intersectObject(hit)[0] : null;
      hovering = !!h;
      if (h) { const lp = blob.worldToLocal(h.point.clone()); blobU.uMouse.value.lerp(lp, 0.2); }
    } else hovering = false;
    document.documentElement.classList.toggle("blob-hover", hovering || dragging);
    blobU.uHover.value += ((hovering ? 1 : 0) - blobU.uHover.value) * 0.06;
    pulse *= 0.94;
    blobU.uAmp.value = 0.22 + pulse * 0.4;

    if (!dragging) {
      rot.x += rotVel.x; rot.y += rotVel.y; rotVel.multiplyScalar(0.95);
      if (!reduceMotion) rot.y += mdt * 0.12;
    }
    rot.x = THREE.MathUtils.clamp(rot.x, -1.2, 1.2);
    blob.rotation.set(rot.x, rot.y, 0);
    hero.position.set(heroX + pSmooth.x * 0.25, heroY + pSmooth.y * 0.2 + heroP * 1.2, -heroP * 1.5);
    hero.scale.setScalar(heroS * (0.6 + 0.4 * blobVis) * (1 + pulse * 0.06));
    hero.rotation.set(pSmooth.y * -0.15, pSmooth.x * 0.25, 0);
    rings[0].rotation.z = t * 0.15; rings[1].rotation.z = -t * 0.1;
    sat.position.set(Math.cos(t * 0.9) * 2.25, Math.sin(t * 0.9) * 2.25, 0);

    // mouse in world (for particle repulsion)
    ray.setFromCamera(pointer, camera);
    if (pointerActive && ray.ray.intersectPlane(plane, mouseWorld)) pU.uMouse.value.lerp(mouseWorld, 0.25);
    else pU.uMouse.value.set(99, 99, 0);

    stars.rotation.y = t * 0.01 + pSmooth.x * 0.05;
    stars.rotation.x = pSmooth.y * -0.03;
    stars.position.y = sySmooth / innerHeight * 0.5;

    camera.position.x = pSmooth.x * 0.3;
    camera.position.y = pSmooth.y * 0.2;
    camera.lookAt(0, 0, 0);

    if (coordsEl && sySmooth < innerHeight) coordsEl.textContent = `x ${pointer.x.toFixed(2)} · y ${pointer.y.toFixed(2)}`;

    renderer.render(scene, camera);

    // adaptive quality: drop resolution if frames are slow
    frames++;
    if (frames > 20 && dt > 0.028) slowFrames++;
    if (frames === 120 && slowFrames > 50 && pr > 1) {
      pr = 1; renderer.setPixelRatio(pr); pU.uPR.value = pr; resize();
    }
    if (frames === 2) resolveReady();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // rebuild text shapes once webfonts are in
  document.fonts?.ready.then(() => { buildText(); const p = curPair; curPair = -1; setPair(Math.max(p, 0)); measure(); });
  addEventListener("dl:content", () => setTimeout(measure, 50));

  return {
    ready,
    pulse() { pulse = 1; pU.uScatter.value = 1; },
    setParty(seconds = 6) { party = seconds; pulse = 1; pU.uScatter.value = 1.2; },
  };
}
