import * as THREE from "three";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ */
/*  UI: reveal on scroll, card spotlight + tilt, year                 */
/* ------------------------------------------------------------------ */
document.getElementById("year").textContent = new Date().getFullYear();

const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }),
  { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
);
document.querySelectorAll(".reveal").forEach((el, i) => {
  // stagger siblings inside grids
  const parent = el.parentElement;
  if (parent && (parent.classList.contains("projects") || parent.classList.contains("skills"))) {
    el.style.transitionDelay = `${[...parent.children].indexOf(el) * 90}ms`;
  }
  io.observe(el);
});

const finePointer = window.matchMedia("(pointer: fine)").matches;
document.querySelectorAll(".card").forEach((card) => {
  card.addEventListener("pointermove", (e) => {
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    card.style.setProperty("--mx", `${x}px`);
    card.style.setProperty("--my", `${y}px`);
    if (finePointer && !reduceMotion && card.classList.contains("tilt")) {
      const rx = ((y / r.height) - 0.5) * -6;
      const ry = ((x / r.width) - 0.5) * 6;
      card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
    }
  });
  card.addEventListener("pointerleave", () => { card.style.transform = ""; });
});

// magnetic button
document.querySelectorAll(".magnetic").forEach((btn) => {
  if (!finePointer || reduceMotion) return;
  btn.addEventListener("pointermove", (e) => {
    const r = btn.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    btn.style.transform = `translate(${x * 0.18}px, ${y * 0.25}px)`;
  });
  btn.addEventListener("pointerleave", () => { btn.style.transform = ""; });
});

/* ------------------------------------------------------------------ */
/*  3D scene                                                          */
/* ------------------------------------------------------------------ */
const canvas = document.getElementById("scene");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
} catch (err) {
  canvas.style.background = "radial-gradient(60% 60% at 70% 40%, rgba(122,162,255,.25), transparent 70%), #08080a";
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x08080a, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x08080a, 0.06);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.set(0, 0, 7);

/* --- noise (Ashima / Stefan Gustavson simplex 3D, MIT) --- */
const noiseGLSL = /* glsl */ `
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

/* --- the blob --- */
const uniforms = {
  uTime: { value: 0 },
  uAmp: { value: 0.22 },
  uFreq: { value: 0.75 },
  uHover: { value: 0 },
  uMouse: { value: new THREE.Vector3(10, 10, 10) },
  uA1: { value: new THREE.Color("#7aa2ff") },
  uA2: { value: new THREE.Color("#b38cff") },
  uA3: { value: new THREE.Color("#5fe3d0") },
};

const blobMat = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: /* glsl */ `
    uniform float uTime, uAmp, uFreq, uHover;
    uniform vec3 uMouse;
    varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
    ${noiseGLSL}
    float disp(vec3 p){
      float t = uTime * 0.25;
      float n = snoise(p * uFreq + vec3(t, t * 0.6, -t * 0.4));
      n += 0.18 * snoise(p * uFreq * 2.1 - vec3(t * 0.8));
      // local bulge toward the cursor
      float m = smoothstep(1.6, 0.0, distance(normalize(p), normalize(uMouse))) * uHover;
      return n * (uAmp + uHover * 0.06) + m * 0.22;
    }
    void main(){
      vec3 p = position;
      vec3 n = normalize(normal);
      float d = disp(p);
      vec3 displaced = p + n * d;
      // recompute normal from neighbours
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
    uniform vec3 uA1, uA2, uA3; uniform float uTime;
    varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
    void main(){
      vec3 n = normalize(vN);
      float fres = pow(1.0 - max(dot(n, vView), 0.0), 2.4);
      // iridescent band driven by normal + displacement
      float band = 0.5 + 0.5 * sin(dot(n, vec3(1.2, 0.8, 0.4)) * 3.0 + vD * 6.0 + uTime * 0.3);
      vec3 iri = mix(mix(uA1, uA2, band), uA3, smoothstep(0.55, 1.0, fres));
      // key + rim light
      vec3 L = normalize(vec3(-0.6, 0.8, 0.7));
      float diff = max(dot(n, L), 0.0);
      vec3 H = normalize(L + vView);
      float spec = pow(max(dot(n, H), 0.0), 60.0);
      vec3 base = vec3(0.035, 0.035, 0.05);
      vec3 col = base + iri * (0.18 + 0.55 * diff) * 0.55;
      col += iri * fres * 1.15;
      col += spec * 0.9;
      // subtle contour lines
      float lines = smoothstep(0.92, 1.0, abs(sin(vPos.y * 18.0 + vD * 10.0)));
      col += iri * lines * 0.06;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
});

const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 96), blobMat);
const blobGroup = new THREE.Group();
blobGroup.add(blob);
scene.add(blobGroup);

/* --- orbit rings --- */
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 });
const rings = [];
[[2.25, 0.004, 1.1, 0.2], [2.7, 0.003, -0.5, 0.9]].forEach(([r, t, rx, ry]) => {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 220), ringMat);
  ring.rotation.set(rx, ry, 0);
  blobGroup.add(ring);
  rings.push(ring);
});
// small satellite on the first ring
const sat = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 24), new THREE.MeshBasicMaterial({ color: 0x5fe3d0 }));
rings[0].add(sat);

/* --- star field --- */
const STARS = 1800;
const starPos = new Float32Array(STARS * 3);
const starSeed = new Float32Array(STARS);
for (let i = 0; i < STARS; i++) {
  const r = 4 + Math.random() * 14;
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(2 * Math.random() - 1);
  starPos.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph) - 4], i * 3);
  starSeed[i] = Math.random();
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
starGeo.setAttribute("seed", new THREE.BufferAttribute(starSeed, 1));
const starMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: uniforms.uTime, uPR: { value: renderer.getPixelRatio() } },
  vertexShader: /* glsl */ `
    attribute float seed; uniform float uTime, uPR; varying float vA;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.0 + seed * 2.2) * uPR * (8.0 / -mv.z);
      vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.6 + seed * 1.6) + seed * 40.0));
    }`,
  fragmentShader: /* glsl */ `
    varying float vA;
    void main(){
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d) * vA;
      gl_FragColor = vec4(vec3(0.85, 0.88, 1.0), a * 0.8);
    }`,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

/* ------------------------------------------------------------------ */
/*  Interaction                                                        */
/* ------------------------------------------------------------------ */
const pointer = new THREE.Vector2(0, 0);       // normalised -1..1
const pointerSmooth = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
const hitSphere = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 16), new THREE.MeshBasicMaterial({ visible: false }));
blobGroup.add(hitSphere);

let dragging = false, lastX = 0, lastY = 0;
const rotVel = new THREE.Vector2(0.0, 0.0);
const rot = new THREE.Vector2(0.2, 0);
let hoverTarget = 0;

window.addEventListener("pointermove", (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (dragging) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    rotVel.set(dy * 0.0035, dx * 0.0035);
    rot.x += dy * 0.006; rot.y += dx * 0.006;
    lastX = e.clientX; lastY = e.clientY;
  }
}, { passive: true });

canvas.addEventListener("pointerdown", (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  canvas.classList.add("dragging");
});
window.addEventListener("pointerup", () => { dragging = false; canvas.classList.remove("dragging"); });
window.addEventListener("pointercancel", () => { dragging = false; canvas.classList.remove("dragging"); });

// click pulse
let pulse = 0;
canvas.addEventListener("click", () => { pulse = 1; });

/* ------------------------------------------------------------------ */
/*  Layout / resize / scroll                                           */
/* ------------------------------------------------------------------ */
let isMobile = false;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  isMobile = w < 760;
}
window.addEventListener("resize", resize);
resize();

let scrollP = 0;
window.addEventListener("scroll", () => { scrollP = Math.min(scrollY / innerHeight, 3); }, { passive: true });

/* ------------------------------------------------------------------ */
/*  Loop                                                               */
/* ------------------------------------------------------------------ */
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
let scrollSmooth = 0;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  uniforms.uTime.value = reduceMotion ? 0 : t;

  pointerSmooth.lerp(pointer, 0.06);
  scrollSmooth += (scrollP - scrollSmooth) * 0.08;

  // hover detection on the blob
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(hitSphere)[0];
  hoverTarget = hit ? 1 : 0;
  if (hit) {
    tmp.copy(hit.point);
    blob.worldToLocal(tmp);
    uniforms.uMouse.value.lerp(tmp, 0.2);
  }
  uniforms.uHover.value += (hoverTarget - uniforms.uHover.value) * 0.06;

  pulse *= 0.94;
  uniforms.uAmp.value = 0.22 + pulse * 0.4;

  // drag inertia + idle spin
  if (!dragging) {
    rot.x += rotVel.x; rot.y += rotVel.y;
    rotVel.multiplyScalar(0.95);
    if (!reduceMotion) rot.y += dt * 0.12;
  }
  rot.x = THREE.MathUtils.clamp(rot.x, -1.2, 1.2);
  blob.rotation.set(rot.x, rot.y, 0);

  // position: right side on desktop, centred on mobile; drifts as you scroll
  const baseX = isMobile ? 0.15 : 2.15;
  const baseY = isMobile ? 1.05 : 0.05;
  blobGroup.position.x = baseX + pointerSmooth.x * 0.25 + scrollSmooth * (isMobile ? 0 : 0.6);
  blobGroup.position.y = baseY + pointerSmooth.y * 0.2 + scrollSmooth * 1.2;
  blobGroup.position.z = -scrollSmooth * 1.8;
  const s = isMobile ? 0.62 : 0.86;
  blobGroup.scale.setScalar(s * (1 + pulse * 0.06));

  blobGroup.rotation.x = pointerSmooth.y * -0.15;
  blobGroup.rotation.y = pointerSmooth.x * 0.25;
  rings[0].rotation.z = t * 0.15;
  rings[1].rotation.z = -t * 0.1;
  sat.position.set(Math.cos(t * 0.9) * 2.25, Math.sin(t * 0.9) * 2.25, 0);

  stars.rotation.y = t * 0.01 + pointerSmooth.x * 0.05;
  stars.rotation.x = pointerSmooth.y * -0.03;
  stars.position.y = scrollSmooth * 0.8;

  camera.position.x = pointerSmooth.x * 0.3;
  camera.position.y = pointerSmooth.y * 0.2;
  camera.lookAt(0, 0, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
