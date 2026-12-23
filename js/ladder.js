// Layout 2: the landing lineup and seven machines rendered in Blender, from microcontroller to agents. Scroll picks the machine.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RENDERS } from "./renders.js?v=6f66af58";

const section = document.querySelector(".ladder"), canvas = document.querySelector("[data-ladder]");
const stage = document.querySelector(".stage");
const steps = [...document.querySelectorAll(".step")], rail = [...document.querySelectorAll(".rail button")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 860px)");
let current = -1;

// ---------- scroll to step (works even if WebGL is unavailable) ----------
const stepTop = (i) => section.offsetTop + (i / (steps.length - 1)) * (section.offsetHeight - innerHeight);
function onScroll() {
  const p = (scrollY - section.offsetTop) / (section.offsetHeight - innerHeight);
  const i = Math.round(Math.min(1, Math.max(0, p)) * (steps.length - 1));
  if (i === current) return;
  current = i;
  steps.forEach((s, k) => s.classList.toggle("on", k === i));
  stage.classList.toggle("home", i === 0);
  rail.forEach((b, k) => k === i - 1 ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current"));
}
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
rail.forEach((b, k) => b.addEventListener("click", () => scrollTo({ top: stepTop(k + 1), behavior: reduced ? "auto" : "smooth" })));
onScroll();

// ---------- helpers ----------
function paint(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"), t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; draw(x, w, h, t); return t;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- Blender renders: each machine is shot from several angles and blended, so it still turns ----------
const loader = new THREE.TextureLoader();
const VERT = "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }";
// a,b: neighbouring angles, la,lb: their light maps (R light, G its phase, B overhead cable or eye), fan discs are spun inside the picture
const FRAG = `uniform sampler2D a,b,la,lb,wa,wb; uniform float wf,f,o,p,s,c,t,lit,spin,wire,blink; uniform vec3 glow; uniform vec4 fa[4]; uniform vec2 fc[4]; varying vec2 v;
vec2 flow(sampler2D m, vec2 q){ return (texture2D(m,q).rg*255.-128.)/127.*wf; }
vec4 fan(sampler2D m, vec2 q, vec2 ce, vec4 e){ // e = the disc's x and y axes in picture space
  float d=e.x*e.w-e.y*e.z; vec2 r=q-ce, k=vec2(r.x*e.w-r.y*e.z, r.y*e.x-r.x*e.y)/d; float l=length(k); vec4 z=texture2D(m,q); if(l>.955) return z;
  vec4 n=vec4(0.); for(int i=0;i<6;i++){ float w=-spin-float(i)*.045, cs=cos(w), sn=sin(w); vec2 h=vec2(k.x*cs-k.y*sn,k.x*sn+k.y*cs); n+=texture2D(m,ce+h.x*e.xy+h.y*e.zw); }
  return mix(n/6., z, smoothstep(.9,.955,l)); }
vec4 pic(sampler2D m, vec2 q, int k){ vec4 z=texture2D(m,q); if(spin==0.) return z;
  vec2 c0=k==0?fc[0]:fc[2], c1=k==0?fc[1]:fc[3]; vec4 e0=k==0?fa[0]:fa[2], e1=k==0?fa[1]:fa[3]; return abs(q.x-c0.x)<abs(q.x-c1.x)?fan(m,q,c0,e0):fan(m,q,c1,e1); }
float on(float h){ float w=2.5+9.*fract(h*7.3), n=fract(sin(floor(t*w+h*40.)*12.99+h*78.2)*43758.5); return lit>1.5 ? .5+.5*sin(t*2.4+h*6.) : step(.38,n); }
vec3 lamp(vec3 col, sampler2D m, vec2 q){ vec4 l=texture2D(m,q), h=texture2D(m,q,3.5); 
  if(l.r>.1) col*=mix(lit>1.5?.5:.25,2.6,on(l.g/l.r)); if(h.r>.004) col+=glow*min(.7,h.r*2.6)*on(clamp(h.g/h.r,0.,1.));
  if(wire>0. && l.b>.12){ float d=abs(l.b-.1-fract(t*.42)), e=abs(l.b-.1-fract(t*.42+.5)); col+=vec3(.55,.95,1.)*exp(-min(d,e)*min(d,e)*900.)*1.2; }
  if(blink>0. && l.b>.5) col=mix(col,vec3(.012,.016,.018),blink); return col; }
void main(){ if(v.y<c) discard; vec2 q=v+vec2(0.,s); if(q.y>1.) discard; vec2 qa=q, qb=q;
  if(f>0.){ qa=q-flow(wa,q)*f; qa=q-flow(wa,qa)*f; qb=q+flow(wb,q)*(1.-f); qb=q+flow(wb,qb)*(1.-f); } // slide both pictures to the same in-between angle, then blend
  vec4 x=pic(a,qa,0), y=f>0.?pic(b,qb,1):x; float k=mix(x.a,y.a,f); if(k<.004) discard; vec3 r=x.rgb, w=y.rgb;
  if(lit>0.){ r=lamp(r,la,qa); w=f>0.?lamp(w,lb,qb):r; } gl_FragColor=vec4(mix(r*x.a,w*y.a,f)/k*p,k*o); }`;
const dark = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dark.needsUpdate = true;
// tall: height in scene units when it has the screen to itself. Small pictures serve the landing, full ones the close-ups.
function shot(key, tall = 1, look = {}) {
  const m = RENDERS[key], g = new THREE.Group(), n = m.n, mid = (n - 1) >> 1, H = tall / m.tall, W = H * m.ar, big = { p: [], l: [] }, tiny = { p: [], l: [] }, flows = [];
  const val = (x) => ({ value: x }), u = { a: val(null), b: val(null), la: val(dark), lb: val(dark), wa: val(null), wb: val(null), wf: val(m.flow || 0), f: val(0), o: val(1), p: val(1), s: val(0), c: val(-1), t: val(0), lit: val(m.lights ? look.lit || 1 : 0), spin: val(0), wire: val(look.wire || 0), blink: val(0), glow: val(new THREE.Vector3(...(look.glow || [0, 0, 0]))), fa: val([0, 1, 2, 3].map(() => new THREE.Vector4())), fc: val([0, 1, 2, 3].map(() => new THREE.Vector2(-9, -9))) };
  const geo = new THREE.PlaneGeometry(W, H); geo.translate((0.5 - m.cx) * W, (0.5 - m.base) * H, 0);
  const plane = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, vertexShader: VERT, fragmentShader: FRAG }));
  plane.renderOrder = 3; plane.frustumCulled = false; g.add(plane);
  const load = (name) => loader.loadAsync(new URL(`../assets/render/${name}?v=${m.v}`, import.meta.url).href);
  const pic = async (set, i, tag) => { const x = await load(n > 1 ? `${key}-${i}${tag}.webp` : `${key}.webp`); x.anisotropy = 8; if (m.lights) { const l = await load(`${key}-${i}${tag}-l.webp`); l.magFilter = THREE.NearestFilter; l.minFilter = THREE.NearestMipmapLinearFilter; set.l[i] = l; } if (n > 1 && !flows[i]) { const w = await load(`${key}-${i}-f.webp`); w.generateMipmaps = false; w.minFilter = THREE.LinearFilter; flows[i] = w; } set.p[i] = x; };
  let v = 0, asked = {};
  const fans = (k, i) => m.fans?.[i].forEach((r, j) => { u.fc.value[k * 2 + j].set(r[0], r[1]); u.fa.value[k * 2 + j].set(r[2], r[3], r[4], r[5]); });
  function show(q, near) {
    const i = Math.min(n - 2, Math.floor(q)), whole = (s) => s.p[i] && s.p[i + 1], s = near ? (whole(big) ? big : whole(tiny) ? tiny : null) : whole(tiny) ? tiny : null;
    if (n < 2 || !s) { u.a.value = big.p[mid]; u.la.value = big.l[mid] || dark; u.f.value = 0; fans(0, mid); return; }
    u.a.value = s.p[i]; u.b.value = s.p[i + 1]; u.la.value = s.l[i] || dark; u.lb.value = s.l[i + 1] || dark; u.wa.value = flows[i]; u.wb.value = flows[i + 1]; u.f.value = q - i; fans(0, i); fans(1, i + 1);
  }
  return { g, plane, u, h: tall, ready: pic(big, mid, "").then(() => show(mid, false)),
    more: (near) => { const w = near ? "big" : "tiny"; if (asked[w] || n < 2) return Promise.resolve(); asked[w] = true; const jobs = []; for (let i = 0; i < n; i++) if (!near || i !== mid) jobs.push(pic(near ? big : tiny, i, near ? "" : "s").catch(() => {})); return Promise.all(jobs); },
    swing: (x) => { v = x; },
    turn: (want, k, near) => { v += (THREE.MathUtils.clamp(want, -1, 1) - v) * k; show(n < 2 ? 0 : (v + 1) / 2 * (n - 1), near); },
    rest: () => [big.p, big.l].forEach((l) => l.forEach((x, i) => i !== mid && x.dispose())), power: (x) => { u.p.value = 0.35 + 0.65 * x; },
    tick(t) { u.t.value = t % 600; if (m.fans) u.spin.value = 0.001 + (t * 5) % 6.28318; if (look.eyes) { const e = t % 3.7; u.blink.value = e < 0.13 || (e > 0.26 && e < 0.36 && t % 11 < 3.7) ? 1 : 0; } } };
}
function tower() {
  const m = shot("tower", 3.15, { lit: 2, glow: [1.2, 0.12, 0.06] }), { power, tick } = m; let on = 1;
  const waves = [0, 1, 2].map(() => { const w = new THREE.Mesh(new THREE.TorusGeometry(1, 0.009, 8, 110), new THREE.MeshBasicMaterial({ color: 0x13713f, transparent: true, depthWrite: false, depthTest: false })); w.rotation.x = Math.PI / 2 - 0.22; w.position.y = 2.57; w.renderOrder = 2; m.g.add(w); return w; });
  m.power = (x) => { on = x; power(1); }; m.tick = (t) => { tick(t); waves.forEach((w, i) => { const p = (t * 0.32 + i / 3) % 1; w.scale.setScalar(0.35 + p * 1.05); w.material.opacity = (1 - p) * 0.75 * on; }); };
  return m;
}
// the live stream's hearts float up from the third phone
function phones() {
  const m = shot("phones", 2.75), { tick } = m;
  const map = paint(64, 64, (x) => { x.fillStyle = "#fff"; x.beginPath(); x.moveTo(32, 54); x.bezierCurveTo(4, 34, 6, 10, 20, 10); x.bezierCurveTo(27, 10, 31, 15, 32, 20); x.bezierCurveTo(33, 15, 37, 10, 44, 10); x.bezierCurveTo(58, 10, 60, 34, 32, 54); x.fill(); });
  const hearts = [0xfe2c55, 0xff6b8b, 0xffb340, 0xfe2c55, 0x25c9c4].map((c) => { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, transparent: true, depthTest: false, depthWrite: false })); h.renderOrder = 4; m.g.add(h); return h; });
  m.tick = (t) => { tick(t); hearts.forEach((h, i) => { const p = (t * 0.27 + i / 5) % 1; h.position.set(1.2 + 0.16 * Math.sin(p * 7 + i * 2) + p * 0.12, 0.5 + p * 2.75, 0.1); h.scale.setScalar(0.3 * Math.min(1, p * 6)); h.material.opacity = Math.min(1, (1 - p) * 2.2) * m.u.o.value; }); };
  return m;
}

// ---------- stage ----------
async function start() {
  await Promise.race([document.fonts.load("500 30px Geist"), new Promise((r) => setTimeout(r, 1500))]);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1.5, 90), pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight(0xfff4e2, 2.1); sun.position.set(-3.5, 8, 5.5); scene.add(sun);
  const GAP = 3.5, machines = [shot("chip", 2.0, { glow: [0.1, 0.9, 0.35] }), shot("pi", 2.5, { glow: [0.1, 0.9, 0.35] }), phones(), shot("desktop", 1.12, { lit: 2 }), shot("rack", 3.2, { wire: 1, glow: [0.2, 0.95, 0.55] }), tower(), shot("bot", 2.7, { lit: 2, eyes: 1, glow: [0.9, 0.4, 0.05] })];
  machines[6].bot = true; machines.forEach((m, i) => { m.x = (i - 3) * GAP; m.s = 1; m.k = 0; scene.add(m.g); });

  // landing: a snow bank, falling snow, and the lineup from small to big
  const snowGeo = new THREE.PlaneGeometry(70, 16, 160, 50); snowGeo.rotateX(-Math.PI / 2);
  for (let i = 0, a = snowGeo.attributes.position; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i); a.setY(i, 0.1 * Math.sin(x * 0.55 + z * 0.3) + 0.06 * Math.sin(x * 1.7 - z * 0.9) + 0.03 * Math.sin(x * 4.1 + z * 2.3) - 0.1 - Math.max(0, -z - 4.5) * 0.5); }
  snowGeo.computeVertexNormals();
  const snow = new THREE.Mesh(snowGeo, new THREE.MeshStandardMaterial({ color: 0xf4f6fa, emissive: 0xc9d2e0, emissiveIntensity: 0.22, roughness: 0.95, envMapIntensity: 0.8, transparent: true })); snow.position.z = 3; scene.add(snow);
  const F = 260, fp = new Float32Array(F * 3); for (let i = 0; i < F; i++) { fp[i * 3] = (Math.random() - 0.5) * 34; fp[i * 3 + 1] = Math.random() * 15 - 1; fp[i * 3 + 2] = Math.random() * 10 - 2; }
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(fp, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.085, transparent: true, depthWrite: false, map: paint(32, 32, (x) => { const r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "#fff"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, 32, 32); }) })); flakes.renderOrder = 6; scene.add(flakes);
  const SIZE = [0.31, 0.36, 0.47, 0.74, 0.67, 2.05], line = { w: 20, s: 1, at: [] };
  function arrange() {
    const w = canvas.clientWidth, h = canvas.clientHeight, H = Math.max(1.02 * h, 0.51 * w), right = Math.min(-10, 0.28 * w - 0.397 * H), me = 1 - (right + 0.397 * H) / w;
    line.w = small.matches ? 10.5 : 20; line.s = small.matches ? 0.82 : Math.min(1, 1.55 * h / w + 0.03); line.me = me;
    line.at = small.matches ? [0.07, 0.194, 0.34, 0.545, 0.754, 0.913] : [0.075, 0.195, 0.325, 0.49, 0.72].map((f) => f * me).concat((1 + me) / 2 + 0.018);
    rail.forEach((b, i) => b.style.setProperty("--fx", line.at[i] ?? 0.5));
    const cta = stage.querySelector(".cta"); stage.style.setProperty("--me", me.toFixed(4)); stage.style.setProperty("--ct", cta.offsetTop + cta.offsetParent.offsetTop + "px"); placeFun();
  }
  let home = current === 0 ? 1 : 0, first0 = true;

  // snow bank extras: footprints to the person, a snowman in a chip cap, a marmot, and snow that puffs when poked
  const snowY = (x, wz) => { const z = wz - 3; return 0.1 * Math.sin(x * 0.55 + z * 0.3) + 0.06 * Math.sin(x * 1.7 - z * 0.9) + 0.03 * Math.sin(x * 4.1 + z * 2.3) - 0.1; };
  const fun = new THREE.Group(); scene.add(fun);
  const prints = Array.from({ length: 11 }, () => { const p = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshBasicMaterial({ color: 0x7f95b3, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -40 })); p.rotation.x = -Math.PI / 2; fun.add(p); return p; });
  const man = shot("snowman", 1.55), cap = shot("cap", 1.55), marmot = shot("marmot", 0.68), den = shot("den", 0.68);
  man.g.add(cap.plane); marmot.g.add(den.plane); den.plane.renderOrder = cap.plane.renderOrder = 4; marmot.u.c.value = RENDERS.marmot.base + 0.02; fun.add(man.g, marmot.g);
  const BP = 46, bp = new Float32Array(BP * 3).fill(-50), bv = Array.from({ length: BP }, () => V(0, 0, 0)), burst = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(bp, 3)), flakes.material.clone()); burst.material.size = 0.24; burst.frustumCulled = false; burst.renderOrder = 6; scene.add(burst);
  let hop = 9, duck = 0, burstT = 9, denAt = { x: 0, y: 0 };
  function placeFun() {
    const d = line.w / (2 * Math.tan(THREE.MathUtils.degToRad(15)) * canvas.clientWidth / canvas.clientHeight), X = (f, z) => (f - 0.5) * line.w * (d - z) / d, put = (o, f, z, s) => { const x = X(f, z); o.position.set(x, snowY(x, z), z); o.scale.setScalar(s); };
    fun.visible = !small.matches; put(man.g, line.me - 0.112, 0.9, line.s); put(marmot.g, 0.345 * line.me + 0.062, 4.6, line.s); denAt = { x: 0.345 * line.me + 0.062, y: 0.94 };
    prints.forEach((p, i) => { const u = i / 10, z = 5.4 - 4.6 * u, x = X(line.me - 0.2 + 0.19 * u, z) + (i % 2 ? 0.17 : -0.17) * line.s; p.position.set(x, snowY(x, z) + 0.05, z); p.scale.set(0.8 * line.s, 1.9 * line.s, 1); p.rotation.z = -0.35; });
  }
  function runFun(dt, t) {
    fun.visible = !small.matches && home > 0.35; burst.visible = home > 0.35; hop += dt; burstT += dt;
    const e = Math.min(1, hop / 0.7); cap.plane.position.y = Math.sin(e * Math.PI) * 0.45; cap.plane.scale.x = 1 - 0.12 * Math.sin(e * Math.PI);
    const near = Math.hypot(ptr.x + 0.5 - denAt.x, (ptr.y + 0.5 - denAt.y) * 0.7) < 0.07, up = reduced || (!near && (t % 9) > 1.6); duck += ((up ? 1 : 0) - duck) * (reduced ? 1 : 1 - Math.exp(-dt * (up ? 5 : 14))); marmot.u.s.value = (1 - duck) * RENDERS.marmot.tall * 1.08;
    if (burstT < 1.3) { for (let i = 0; i < BP; i++) { bv[i].y -= 9 * dt; bp[i * 3] += bv[i].x * dt; bp[i * 3 + 1] += bv[i].y * dt; bp[i * 3 + 2] += bv[i].z * dt; } burst.geometry.attributes.position.needsUpdate = true; } else burst.visible = false;
  }
  const ray = new THREE.Raycaster();
  stage.addEventListener("pointerdown", (e) => {
    if (current !== 0 || reduced || e.target.closest("a,button")) return;
    const r = canvas.getBoundingClientRect(); ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam);
    const onMan = fun.visible && ray.intersectObject(man.plane).find((x) => Math.abs(x.uv.x - 0.5) < 0.2 && x.uv.y > 0.12), hit = onMan || ray.intersectObject(snow)[0]; if (!hit) return;
    if (onMan) hop = 0; burstT = 0; for (let i = 0; i < BP; i++) { const a = Math.random() * 6.283, v = 0.4 + Math.random() * 1.5; bv[i].set(Math.cos(a) * v, 1.6 + Math.random() * 2.6, Math.sin(a) * v * 0.6); bp.set([hit.point.x, hit.point.y + 0.05, hit.point.z + 0.1], i * 3); }
  });

  // entry, once per visit: machines drop into the snow small to big, then the lights and the signal come on
  const root = document.documentElement, FALL = 0.5, begin = (m, i) => (m.bot ? 3.1 : 1.6 + i * 0.16), PUFF = 34, END = 4.6;
  let entry = root.classList.contains("entry") && !reduced && current === 0 ? 0 : END; if (entry) root.classList.remove("entry", "go");
  const loadedAt = performance.now();
  const pp = new Float32Array(6 * PUFF * 3).fill(-50), pv = Array.from({ length: 6 * PUFF }, () => { const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 1.5; return [Math.cos(a) * r, 1.3 + Math.random() * 2.4, Math.sin(a) * r * 0.6 + 0.5]; });
  const puffs = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pp, 3)), flakes.material.clone()); puffs.material.size = 0.36; puffs.material.opacity = 0.95; puffs.frustumCulled = false; puffs.renderOrder = 6; puffs.visible = false; scene.add(puffs);
  function endEntry() { entry = END; puffs.visible = false; machines.forEach((m) => m.power?.(1)); rail.forEach((b) => { b.style.opacity = ""; }); root.classList.remove("entry", "go"); }
  function runEntry() {
    // follow the CSS camera clock, but never skip the drops when the 3D loads late
    const at = window.entryAt; entry = at ? (performance.now() - Math.max(at, loadedAt - 1500)) / 1000 : 0; if (entry >= END || current !== 0) return endEntry();
    puffs.visible = true;
    for (let i = 0; i < 6; i++) {
      const e = entry - begin(machines[i], i) - FALL, x = (line.at[i] - 0.5) * line.w, s = line.s * (0.55 + SIZE[i] * 0.4); rail[i].style.opacity = e < 0 ? "0" : "1";
      for (let k = 0; k < PUFF; k++) { const j = i * PUFF + k, v = pv[j], y = v[1] * s * e - 4.6 * s * e * e; if (e < 0 || y < -0.3) pp[j * 3 + 1] = -50; else { pp[j * 3] = x + v[0] * s * (0.35 + e); pp[j * 3 + 1] = y; pp[j * 3 + 2] = v[2] * s * (0.6 + e); } }
    }
    puffs.geometry.attributes.position.needsUpdate = true;
    const c = entry - begin(machines[4], 4) - FALL - 0.08; machines[4].power(c < 0 ? 0.05 : c > 0.55 ? 1 : Math.sin(c * 47) * Math.sin(c * 19) > 0.1 ? 0.9 : 0.12);
    machines[5].power(THREE.MathUtils.clamp((entry - begin(machines[5], 5) - FALL - 0.15) / 0.5, 0, 1));
  }

  const pos = V(0, 0, 0), look = V(0, 0, 0), wantP = V(0, 0, 0), wantL = V(0, 0, 0), ptr = { x: 0, y: 0 };
  let first = true, spread = 6;
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); arrange(); cam.aspect = w / h; cam.updateProjectionMatrix(); first = true; if (reduced) draw(0); }
  function aim() {
    const tan = Math.tan(THREE.MathUtils.degToRad(15));
if (current === 0) { const d = line.w / (2 * tan * cam.aspect), H = line.w / cam.aspect; wantL.set(0, H * (small.matches ? 0.37 : 0.343), 0); wantP.set(0, wantL.y + 1.6, d); spread = line.w / 2 + 2; return; }
    const m = machines[current - 1], d = small.matches ? Math.max(9, 5.2 / (2 * tan * cam.aspect)) : Math.max(8.1, 7.8 / (2 * tan * cam.aspect)), h = 2 * tan * d, off = small.matches ? 0 : h * cam.aspect * 0.2;
    if (small.matches) { // phones: fit the machine between the header and the top of its text
      const H = canvas.clientHeight, a = 74, b = Math.max(a + 60, steps[current].offsetTop - 8), v = Math.max(h, m.h * 1.2 * H / (b - a));
      wantL.set(m.x, m.h / 2 - (H - a - b) / 2 * v / H, 0); wantP.set(m.x, wantL.y + 1.5, v / (2 * tan)); spread = 4; return;
    }
    wantL.set(m.x - off, 1.3, 0); wantP.set(m.x - off, wantL.y + 1.5, d); spread = 4;
  }
  function draw(dt) {
    const t = performance.now() / 1000, k = first || reduced ? 1 : 1 - Math.exp(-dt * 4.2); aim();
    pos.lerp(wantP, k); look.lerp(wantL, k); first = false; cam.position.set(pos.x + ptr.x * 0.5, pos.y - ptr.y * 0.3, pos.z); cam.lookAt(look);
    const ease = (r) => (reduced || first0 ? 1 : 1 - Math.exp(-dt * r)); home += ((current === 0 ? 1 : 0) - home) * ease(5); first0 = false; if (entry < END) runEntry(); runFun(dt, t);
    snow.visible = flakes.visible = home > 0.02; snow.material.opacity = Math.min(1, home * 1.15); flakes.material.opacity = home * 0.95;
    if (flakes.visible) { for (let i = 0; i < F; i++) { fp[i * 3 + 1] -= dt * (0.55 + (i % 5) * 0.12); fp[i * 3] += dt * 0.25 * Math.sin(t * 0.6 + i); if (fp[i * 3 + 1] < -1) fp[i * 3 + 1] = 14; } flakes.geometry.attributes.position.needsUpdate = true; }
    machines.forEach((m, i) => {
      const on = current === 0 || i === current - 1; if (on && current > 0) { if (m.on !== current) { m.on = current; m.more(true).then(() => machines[current]?.more(true)); if (!reduced) m.swing(-1); } } else if (m.on) { m.on = 0; } m.s += ((on ? 1 : 0) - m.s) * ease(7); m.k += ((current === 0 ? 0 : 1) - m.k) * ease(5); m.g.visible = m.s > 0.01; if (!m.g.visible) { if (m.live) { m.live = false; m.rest(); } return; } m.live = true;
      let lx = (line.at[i] - 0.5) * line.w, ly = 0, ls = (SIZE[i] || 0) * line.s;
      if (m.bot) { // the agent hops along the first five machines and back
        const u = (reduced ? 3 : t * 0.5) % 8, q = u < 4 ? u : 8 - u, n = Math.min(3, Math.floor(q)), f = THREE.MathUtils.smoothstep(q - n, 0.25, 0.75), top = (j) => machines[j].h * SIZE[j] * line.s;
        ls = 0.21 * line.s; lx = (THREE.MathUtils.lerp(line.at[n], line.at[n + 1], f) - 0.5) * line.w; ly = THREE.MathUtils.lerp(top(n), top(n + 1), f) + Math.sin(f * Math.PI) * 0.75 * line.s;
      }
      const L = THREE.MathUtils.lerp; m.g.position.set(L(lx, m.x, m.k), L(ly, 0, m.k), 0); m.g.scale.setScalar(L(ls, 1, m.k) * m.s);
      if (entry < END) { const p = (entry - begin(m, i)) / FALL; if (p <= 0) { m.g.visible = false; return; } if (p < 1) m.g.position.y += (1 - p * p) * line.w / cam.aspect * 0.85; else if (p < 1.5) m.g.scale.y *= 1 - 0.13 * Math.sin((p - 1) * 2 * Math.PI); }
      m.u.o.value = i === current - 1 || current === 0 ? 1 : m.s; const near = m.k > 0.5; m.turn(reduced ? 0 : (near ? 0.55 : 0.4) * Math.sin(t * 0.55 + i * 1.3) + ptr.x * (near ? 1.4 : 0.8), ease(3.2), near); if (!reduced) m.tick(t);
      if (m.bot && near && !reduced) m.g.position.y += 0.05 * Math.abs(Math.sin(t * 2.1));
    });
    renderer.render(scene, cam);
  }
  await Promise.all([...machines, man, cap, marmot, den].map((m) => m.ready));
  new ResizeObserver(resize).observe(canvas); resize();
  let seen = false, last = 0;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);
  draw(0); stage.classList.add("ready"); if (!reduced) setTimeout(async () => { for (const m of machines) await m.more(false); }, 5000); try { sessionStorage.setItem("entry", "1"); } catch { /* private mode */ }
  if (reduced) { addEventListener("scroll", () => draw(0), { passive: true }); draw(0); return; }
  addEventListener("pointermove", (e) => { ptr.x = e.clientX / innerWidth - 0.5; ptr.y = e.clientY / innerHeight - 0.5; stage.style.setProperty("--mx", ptr.x.toFixed(3)); stage.style.setProperty("--my", ptr.y.toFixed(3)); }, { passive: true });
  requestAnimationFrame(function loop(now) { requestAnimationFrame(loop); const dt = Math.min((now - last) / 1000, 0.05); last = now; if (seen && !document.hidden) draw(dt); });
}
start().catch((e) => { console.error("3D ladder unavailable:", e); document.querySelector(".stage").classList.add("ready"); document.documentElement.classList.remove("entry", "go"); });
