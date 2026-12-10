// 3D 视口：three.js 渲染、拾取拖拽、尺寸标注、棋盘坐标
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { SYS, colLetter } from '/src/core/constants.js';
import { hingeFrame } from '/src/core/modules/_hinge.js';

const OPEN_DEG = 100; // 开盖视图：翻盖掀到 100°（实物靠挡墙停在约 103°）

const G = SYS.G;
const ease = (t) => 1 - Math.pow(1 - t, 3);
const LIFT_FADE = 0.4; // 为看下面的盒子被抬起来的零件：半透明
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtQty = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));

export class Viewer {
  constructor(host, overlay) {
    this.host = host;
    this.overlay = overlay;
    this.items = new Map(); // id → { group, mesh, edges, data }
    this.sel = null;
    this.hov = null;
    this.flags = { explode: false, section: false, dims: true, rulers: true, open: false };
    this.listeners = {};
    this.anims = [];
    this.center = new THREE.Vector2(0, 0); // 底板中心（核心坐标）
    this.plateCells = [5, 4];
    this.openOnly = null;   // 开盖只开这些 id（盒子 + 它的盖子）；null = 全开
    this.liftFor = null;    // 为看这些盒子，把压在它们上面的零件抬起来
    this.contents = new Map(); // 盒子 id → [{ rect, mats: [{ id, value, qty, color, slot }] }]，开盖时浮在格子上
    this.chipSel = null;    // 高亮的物料 id
    this.groups = null;     // 摊开全部收纳时每套的范围和名字 [{ x0, y0, x1, y1, title, letter, name, cur }]
    this.locked = false;    // 摊开时只看不拖
    this.#init();
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => f(...a)); }

  #init() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.localClippingEnabled = true;
    this.host.appendChild(r.domElement);

    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#EDEEF0');
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 20000);
    this.camera.position.set(260, 300, 420);
    const c = (this.controls = new OrbitControls(this.camera, r.domElement));
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.zoomToCursor = true;
    c.maxPolarAngle = Math.PI * 0.495;
    c.minDistance = 40;
    c.maxDistance = 3000;
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    // 只有真的拖动了相机才算离开预设视角（单击选零件也会触发 start）
    let dragging = false;
    c.addEventListener('start', () => { dragging = true; });
    c.addEventListener('end', () => { dragging = false; });
    c.addEventListener('change', () => {
      this.dirty();
      if (dragging && this.viewKind) { this.viewKind = null; this.emit('viewfree'); }
    });

    const hemi = (this.hemi = new THREE.HemisphereLight('#ffffff', '#d9dbe0', 0.55));
    s.add(hemi);
    const key = (this.key = new THREE.DirectionalLight('#ffffff', 1.55));
    key.position.set(180, 420, 260);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.6;
    key.shadow.radius = 4;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight('#eef3ff', 0.35);
    rim.position.set(-300, 200, -200);
    s.add(rim);

    // 根节点：核心坐标 z 向上 → three y 向上
    this.root = new THREE.Group();
    this.root.rotation.x = -Math.PI / 2;
    s.add(this.root);

    const ground = (this.ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShadowMaterial({ opacity: 0.11 })));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    s.add(ground);
    this.gridLines = null;

    this.ray = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.#bindPointer();
    // 叠加层每帧重绘，按下时就读出点的是哪个物料 / 哪套收纳
    this.overlay.addEventListener('pointerdown', (ev) => {
      const c = ev.target.closest('[data-chip]'), g = ev.target.closest('[data-group]');
      if (c) { ev.preventDefault(); this.emit('chip', c.dataset.box, c.dataset.chip); }
      else if (g) { ev.preventDefault(); this.emit('group', g.dataset.group); }
    });
    new ResizeObserver(() => this.resize()).observe(this.host);
    this.resize();
    const loop = (t) => {
      requestAnimationFrame(loop);
      const moving = this.controls.update();
      const animating = this.#tick(t);
      if (this._dirty || moving || animating) {
        this._dirty = false;
        this.renderer.render(this.scene, this.camera);
        this.#overlay();
      }
    };
    requestAnimationFrame(loop);
  }

  dirty() { this._dirty = true; }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty();
  }

  // ── 坐标换算 ──
  toWorld(x, y, z) { return new THREE.Vector3(x - this.center.x, z, -(y - this.center.y)); }
  fromWorld(v) { return { x: v.x + this.center.x, y: -v.z + this.center.y, z: v.y }; }

  setPlate(cells, hasPlate) {
    const [gx, gy] = cells;
    const changed = gx !== this.plateCells[0] || gy !== this.plateCells[1] || hasPlate !== this.hasPlate;
    this.plateCells = [gx, gy];
    this.hasPlate = hasPlate;
    this.center.set((gx * G) / 2, (gy * G) / 2);
    this.root.position.set(-this.center.x, 0, this.center.y);
    if (changed || !this.gridLines) this.#grid();
    this.#fitShadow();
  }

  // 地面网格：近处（底板周围 2 格）清楚，远处淡出
  #grid() {
    if (this.gridLines) { this.root.remove(this.gridLines); disposeGroup(this.gridLines); }
    const [gx, gy] = this.plateCells;
    const g = new THREE.Group();
    const ring = (pad, skip) => {
      const pts = [];
      for (let i = -pad; i <= gx + pad; i++) for (let j = -pad; j < gy + pad; j++) {
        if (skip && i >= -skip && i <= gx + skip && j >= -skip && j < gy + skip) continue;
        pts.push(i * G, j * G, 0, i * G, (j + 1) * G, 0);
      }
      for (let j = -pad; j <= gy + pad; j++) for (let i = -pad; i < gx + pad; i++) {
        if (skip && j >= -skip && j <= gy + skip && i >= -skip && i < gx + skip) continue;
        pts.push(i * G, j * G, 0, (i + 1) * G, j * G, 0);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return geo;
    };
    const near = new THREE.LineSegments(ring(2, 0), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }));
    const far = new THREE.LineSegments(ring(7, 2), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }));
    g.add(near, far);
    g.renderOrder = -1;
    g.position.z = -0.05;
    this.gridLines = g;
    this.root.add(g);
    this.#gridColor();
    this.#bedOutline();
  }
  #gridColor() {
    if (!this.gridLines) return;
    for (const l of this.gridLines.children) l.material.color.set(this.dark ? '#3B3D43' : '#C9CDD3');
    if (this.bedLine) this.bedLine.material.color.set(this.dark ? '#5A5D64' : '#A9ADB4');
  }
  // 打印机热床轮廓（虚线，以底板为中心）
  setBed(W, D) { this.bed = W ? [W, D] : null; this.#bedOutline(); this.dirty(); }
  // 抽屉限高：底板上方 h 处画一圈虚线（0 = 不画）
  setCeiling(h, over = false) {
    const key = h > 0 && this.hasPlate ? `${h}|${this.plateCells}|${over}` : '';
    if (key === this.ceilKey) return;
    this.ceilKey = key;
    if (this.ceilLine) { this.root.remove(this.ceilLine); disposeGroup(this.ceilLine); this.ceilLine = null; }
    if (!key) return this.dirty();
    const [gx, gy] = this.plateCells, W = gx * G, D = gy * G;
    const pts = [[0, 0], [W, 0], [W, D], [0, D], [0, 0]].map(([x, y]) => new THREE.Vector3(x, y, h));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: over ? '#F24822' : this.dark ? '#7A7D84' : '#9A9EA6', dashSize: 5, gapSize: 4, transparent: true, opacity: over ? 0.85 : 0.6, depthWrite: false }));
    line.computeLineDistances();
    line.raycast = () => {};
    this.ceilLine = line;
    this.root.add(line);
    this.dirty();
  }
  setContents(map) { this.contents = map || new Map(); this.dirty(); }
  #bedOutline() {
    if (this.bedLine) { this.root.remove(this.bedLine); this.bedLine.geometry.dispose(); this.bedLine.material.dispose(); this.bedLine = null; }
    if (!this.bed || !this.plateCells) return;
    const [W, D] = this.bed, [gx, gy] = this.plateCells;
    const cx = (gx * G) / 2, cy = (gy * G) / 2, r = 8, pts = [];
    const corner = (x, y, a0) => { for (let k = 0; k <= 6; k++) { const a = a0 + (k / 6) * Math.PI / 2; pts.push(new THREE.Vector3(x + r * Math.cos(a), y + r * Math.sin(a), 0)); } };
    corner(cx + W / 2 - r, cy - D / 2 + r, -Math.PI / 2);
    corner(cx + W / 2 - r, cy + D / 2 - r, 0);
    corner(cx - W / 2 + r, cy + D / 2 - r, Math.PI / 2);
    corner(cx - W / 2 + r, cy - D / 2 + r, Math.PI);
    pts.push(pts[0].clone());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ dashSize: 6, gapSize: 4, transparent: true, opacity: 0.8, depthWrite: false }));
    line.computeLineDistances();
    line.position.z = -0.03;
    line.renderOrder = -1;
    this.bedLine = line;
    this.root.add(line);
    this.#gridColor();
  }
  setTheme(dark) {
    this.dark = dark;
    this.scene.background.set(dark ? '#1A1B1E' : '#EDEEF0');
    this.hemi.groundColor.set(dark ? '#3A3D44' : '#D9DBE0');
    this.hemi.intensity = dark ? 0.62 : 0.55;
    this.ground.material.opacity = dark ? 0.3 : 0.11;
    this.#gridColor();
    for (const rec of this.items.values()) if (rec.deco) rec.deco.material.color.set(dark ? '#8C8779' : '#E9E4DA');
    this.dirty();
  }

  // 阴影范围跟着内容走（摊开后零件会跑到底板外面）
  #fitShadow() {
    const [gx, gy] = this.plateCells;
    let R = Math.max(gx, gy) * G * 0.9 + 120;
    const c = new THREE.Vector3();
    if (this.items.size) {
      const b = this.bounds();
      b.getCenter(c);
      const s = b.getSize(new THREE.Vector3());
      R = Math.max(R * 0.6, Math.hypot(s.x, s.z) / 2 + 80);
    }
    c.y = 0;
    const key = `${Math.round(R)}|${Math.round(c.x)}|${Math.round(c.z)}`;
    if (key === this.shadowKey) return;
    this.shadowKey = key;
    this.key.position.copy(c).add(new THREE.Vector3(180, 420, 260));
    this.key.target.position.copy(c);
    const sc = this.key.shadow.camera;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 2000 + R;
    sc.updateProjectionMatrix();
    this.dirty();
  }
  // 开盖状态：flags.open 且（全开或在 openOnly 里）
  isOpen(id) { return this.flags.open && (!this.openOnly || this.openOnly.has(id)); }

  // ── 场景同步 ──
  // laid: 布局后的条目；meshes: id → { positions, indices } | undefined（构建中）
  sync(laid, meshes) {
    const seen = new Set();
    const off = this.#offsets(laid);
    for (const it of laid) {
      seen.add(it.id);
      let rec = this.items.get(it.id);
      if (!rec) {
        rec = { group: new THREE.Group(), mesh: null, edges: null, ghost: null, key: null, lift: 0 };
        this.root.add(rec.group);
        this.items.set(it.id, rec);
      }
      rec.data = it;
      rec.group.visible = !it.hidden;
      const m = meshes.get(it.id);
      const key = m?.key;
      if (m && key !== rec.key) {
        this.#setMesh(rec, m, it.color);
        rec.key = key;
      } else if (!m && !rec.mesh) {
        this.#ghost(rec, it);
      }
      if (rec.mesh && rec.mesh.material.color.getHexString() !== it.color.slice(1).toLowerCase()) {
        rec.mesh.material.color.set(it.color);
        rec.edges.material.color.copy(edgeColor(it.color));
      }
      const tz = it.pos.z + (this.flags.explode ? this.#explodeLift(it, laid) : 0);
      const o = off.get(it.id);
      rec.lifted = !!o?.lifted;
      const target = new THREE.Vector3(it.pos.x + (o?.x || 0), it.pos.y + (o?.y || 0), tz + (o?.z || 0));
      if (it.type === 'LD' && it.params.style === 'hinge') { this.#hingePose(rec, it, target); continue; }
      rec.group.rotation.x = 0;
      if (!rec.placed) { rec.group.position.copy(target); rec.placed = true; }
      else if (!rec.group.position.equals(target)) this.#animPos(rec.group, target);
    }
    for (const [id, rec] of this.items) {
      if (!seen.has(id)) { this.root.remove(rec.group); disposeGroup(rec.group); this.items.delete(id); }
    }
    let zMin = 0;
    for (const rec of this.items.values()) if (rec.group.visible && rec.mesh) zMin = Math.min(zMin, (rec.zMin ?? 0) + rec.group.position.z);
    this.ground.position.y = zMin - 0.02;
    this.#fitShadow();
    this.#applySection();
    this.#applyHighlight();
    this.dirty();
  }

  // 开盖时的额外位移（核心坐标 mm）：
  // · 平盖 / 叠放盖：抬起并往后挪，露出盒口（盖上叠着的东西跟着走）
  // · 打开的是一摞里下面的盒子：压在它上面的零件整摞抬起、变半透明，让它的盖子能掀开、格子露出来
  #offsets(laid) {
    const out = new Map();
    if (!this.flags.open) return out;
    const byId = new Map(laid.map((l) => [l.id, l]));
    const opened = new Set([...(this.liftFor || [])].filter((id) => byId.get(id) && byId.get(id).type !== 'LD'));
    const lift = (X) => {
      const hinged = laid.some((l) => l.on === X.id && l.type === 'LD' && l.params.style === 'hinge');
      return (hinged ? X.size.D + 18 : Math.max(36, X.size.D * 0.8)) + 10;
    };
    const own = (it) => {
      if (it.type === 'LD' && it.params.style !== 'hinge' && it.on && byId.get(it.on) && this.isOpen(it.id)) return { x: 0, y: it.size.D * 0.62, z: 22 };
      if (it.type !== 'LD' && it.on && opened.size) {
        let X = byId.get(it.on);
        if (X?.type === 'LD') X = X.on ? byId.get(X.on) : null;
        if (X && opened.has(X.id)) return { x: 0, y: 0, z: lift(X), lifted: true };
      }
      return null;
    };
    const get = (it, depth = 0) => {
      if (out.has(it.id)) return out.get(it.id);
      const p = it.on && byId.get(it.on) && depth < 16 ? get(byId.get(it.on), depth + 1) : null;
      const m = own(it);
      const v = p || m ? { x: (p?.x || 0) + (m?.x || 0), y: (p?.y || 0) + (m?.y || 0), z: (p?.z || 0) + (m?.z || 0), lifted: !!(p?.lifted || m?.lifted) } : null;
      out.set(it.id, v);
      return v;
    };
    for (const it of laid) get(it);
    return out;
  }

  // 翻盖：绕合页轴转动。轴心在盖子局部坐标 (0, yA, zA)
  #hingePose(rec, it, base) {
    const f = hingeFrame(it.size.W, it.size.D, 0);
    const axis = new THREE.Vector3(0, f.yA, f.zA);
    const apply = (ang, pos) => {
      rec.group.rotation.x = -ang * Math.PI / 180;
      const turned = axis.clone().applyEuler(rec.group.rotation);
      rec.group.position.copy(pos).add(axis).sub(turned);
    };
    const want = this.isOpen(it.id) ? OPEN_DEG : 0;
    if (!rec.placed) { rec.ang = want; rec.base = base.clone(); apply(want, base); rec.placed = true; return; }
    if (rec.ang === want && rec.base?.equals(base)) return;
    const a0 = rec.ang ?? 0, b0 = rec.base ? rec.base.clone() : base.clone();
    rec.ang = want; rec.base = base.clone();
    this.anims = this.anims.filter((a) => a.obj !== rec.group);
    const p = new THREE.Vector3();
    this.anims.push({ obj: rec.group, t0: performance.now(), dur: Math.abs(want - a0) > 1 ? 520 : 240, fn: (k) => {
      const e = ease(k);
      apply(a0 + (want - a0) * e, p.lerpVectors(b0, base, e));
    } });
  }

  #explodeLift(it, laid) {
    if (it.type === 'BP') return 0;
    // 盖子和叠放件按层级抬高
    let depth = 0, cur = it;
    const byId = new Map(laid.map((l) => [l.id, l]));
    while (cur?.on && byId.get(cur.on)) { depth++; cur = byId.get(cur.on); }
    return depth * 28 + (it.type !== 'BP' ? 10 : 0);
  }

  #ghost(rec, it) {
    if (rec.ghost) return;
    const s = it.size;
    const geo = new THREE.BoxGeometry(s.W, s.D, Math.max(4, it.top));
    const mat = new THREE.MeshBasicMaterial({ color: '#0D99FF', transparent: true, opacity: 0.08, depthWrite: false });
    rec.ghost = new THREE.Mesh(geo, mat);
    rec.ghost.position.z = Math.max(4, it.top) / 2;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#0D99FF', transparent: true, opacity: 0.5 }));
    rec.ghost.add(e);
    rec.group.add(rec.ghost);
  }

  #setMesh(rec, m, color) {
    if (rec.ghost) { rec.group.remove(rec.ghost); disposeGroup(rec.ghost); rec.ghost = null; }
    const geo0 = new THREE.BufferGeometry();
    geo0.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    geo0.setIndex(new THREE.BufferAttribute(m.indices, 1));
    const geo = toCreasedNormals(geo0, (32 * Math.PI) / 180);
    const edgesGeo = new THREE.EdgesGeometry(geo0, 32);
    geo0.dispose();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.64, metalness: 0, envMapIntensity: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.id = rec.data.id;
    const edges = new THREE.LineSegments(edgesGeo, new THREE.LineBasicMaterial({ color: edgeColor(color), transparent: true, opacity: 0.55 }));
    edges.raycast = () => {};
    if (rec.mesh) { rec.group.remove(rec.mesh, rec.edges); rec.mesh.geometry.dispose(); rec.mesh.material.dispose(); rec.edges.geometry.dispose(); rec.edges.material.dispose(); }
    rec.mesh = mesh; rec.edges = edges;
    rec.group.add(mesh, edges);
    // 示意件（如 SKÅDIS 洞洞板）：半透明、不可点选、不投影
    if (rec.deco) { rec.group.remove(rec.deco); disposeGroup(rec.deco); rec.deco = null; }
    if (m.ghost) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.ghost.positions, 3));
      g.setIndex(new THREE.BufferAttribute(m.ghost.indices, 1));
      const gg = toCreasedNormals(g, (32 * Math.PI) / 180);
      const deco = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: this.dark ? '#8C8779' : '#E9E4DA', roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false }));
      deco.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 32), new THREE.LineBasicMaterial({ color: '#B9B2A4', transparent: true, opacity: 0.6 })));
      g.dispose();
      deco.raycast = () => {};
      deco.children[0].raycast = () => {};
      deco.renderOrder = 2;
      rec.deco = deco;
      rec.group.add(deco);
    }
    // 地面跟着最低点走（洞洞板挂架在底板下方）
    geo.computeBoundingBox();
    rec.zMin = geo.boundingBox.min.z;
    // 出现动画
    mesh.material.transparent = true; mesh.material.opacity = 0;
    this.anims.push({ t0: performance.now(), dur: 220, fn: (k) => { mesh.material.opacity = k * (rec.lifted ? LIFT_FADE : 1); if (k >= 1) this.#applySection(); } });
  }

  #animPos(obj, target) {
    const from = obj.position.clone();
    this.anims = this.anims.filter((a) => a.obj !== obj);
    this.anims.push({ obj, t0: performance.now(), dur: 240, fn: (k) => obj.position.lerpVectors(from, target, ease(k)) });
  }

  #tick(now) {
    if (!this.anims.length) return false;
    this.anims = this.anims.filter((a) => {
      const k = Math.min(1, (now - a.t0) / a.dur);
      a.fn(k);
      return k < 1;
    });
    return true;
  }

  select(id) { this.sel = id; this.#applyHighlight(); this.#applySection(); this.dirty(); }
  hover(id) { if (this.hov !== id) { this.hov = id; this.#applyHighlight(); this.dirty(); } }

  #applyHighlight() {
    for (const [id, rec] of this.items) {
      if (!rec.edges) continue;
      const m = rec.edges.material;
      if (id === this.sel) { m.color.set('#0D99FF'); m.opacity = 1; }
      else if (id === this.hov) { m.color.set('#0D99FF'); m.opacity = 0.55; }
      else { m.color.copy(edgeColor(rec.data.color)); m.opacity = 0.55; }
    }
  }

  setFlag(k, v) {
    this.flags[k] = v;
    if (k === 'section') this.#applySection();
    this.dirty();
  }

  #applySection() {
    let planes = [];
    if (this.flags.section) {
      const rec = this.items.get(this.sel) || [...this.items.values()].find((r) => r.data?.type !== 'BP');
      if (rec) {
        const xw = this.toWorld(rec.data.pos.x, 0, 0).x;
        planes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), xw)];
      }
    }
    // 只切选中的零件和它的盖子，其余淡出
    const selRec = this.items.get(this.sel);
    let root = selRec?.data;
    for (let k = 0; k < 6 && root?.on && this.items.get(root.on); k++) root = this.items.get(root.on).data;
    const inGroup = (d) => {
      if (!root) return true;
      let x = d;
      for (let k = 0; k < 7 && x; k++) { if (x.id === root.id) return true; x = x.on ? this.items.get(x.on)?.data : null; }
      return false;
    };
    for (const rec of this.items.values()) {
      if (!rec.mesh) continue;
      const cut = planes.length > 0 && inGroup(rec.data);
      const fade = planes.length > 0 && !cut;
      const op = fade ? 0.15 : rec.lifted ? LIFT_FADE : 1;
      const m = rec.mesh.material;
      m.clippingPlanes = cut ? planes : [];
      m.clipShadows = true;
      m.side = cut ? THREE.DoubleSide : THREE.FrontSide;
      m.transparent = op < 1; m.opacity = op; m.depthWrite = op === 1;
      rec.mesh.castShadow = !fade && !rec.lifted;
      m.needsUpdate = true;
      rec.edges.material.clippingPlanes = cut ? planes : [];
      rec.edges.visible = !fade;
    }
    this.dirty();
  }

  // ── 相机 ──
  bounds(id) {
    const box = new THREE.Box3();
    const list = id ? [this.items.get(id)].filter(Boolean) : [...this.items.values()];
    for (const rec of list) {
      const d = rec.data;
      if (!d || d.hidden) continue;
      const a = this.toWorld(d.pos.x - d.size.W / 2, d.pos.y - d.size.D / 2, d.pos.z);
      const b = this.toWorld(d.pos.x + d.size.W / 2, d.pos.y + d.size.D / 2, d.pos.z + d.top);
      box.expandByPoint(a); box.expandByPoint(b);
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-100, 0, -80), new THREE.Vector3(100, 30, 80));
    return box;
  }

  // 取景：8 个包围盒角点都落在画面横竖各 ~90% 以内（宽窗口、窄窗口都不裁边），
  // 并把内容往上挪，让开底部工具栏
  view(kind, id = null, animate = true) {
    const box = this.bounds(id);
    const c = box.getCenter(new THREE.Vector3());
    const dirs = {
      persp: new THREE.Vector3(0.55, 0.72, 1.0),
      top: new THREE.Vector3(0, 1, 0.0001),
      front: new THREE.Vector3(0, 0.12, 1),
      side: new THREE.Vector3(1, 0.25, 0.15),
    };
    const dir = (dirs[kind] || dirs.persp).clone().normalize();
    // 相机坐标轴（和 lookAt 一致）
    const m = new THREE.Matrix4().lookAt(c.clone().add(dir), c, this.camera.up);
    const right = new THREE.Vector3().setFromMatrixColumn(m, 0), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    const H = Math.max(1, this.host.clientHeight), W = Math.max(1, this.host.clientWidth);
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360), tanH = tanV * (W / H);
    const margin = id ? 0.8 : 0.9;
    const bar = Math.min(0.3, 72 / H * 2);          // 底部工具栏占的 NDC 高度
    const yLo = -margin + bar, yHi = margin;          // 竖直方向可用范围
    const hy = (yHi - yLo) / 2, yc = (yHi + yLo) / 2;
    let dist = 0;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      const x = Math.abs(p.dot(right)), y = Math.abs(p.dot(up)), z = p.dot(dir);
      dist = Math.max(dist, z + x / (margin * tanH), z + y / (hy * tanV));
    }
    dist = Math.max(dist, 40);
    // 内容中心要出现在 yc 处：目标点沿屏幕「下」方向挪
    const target = c.clone().add(up.clone().multiplyScalar(-yc * dist * tanV));
    const pos = target.clone().add(dir.multiplyScalar(dist));
    this.#flyTo(pos, target, animate);
    this.viewKind = kind;
  }

  #flyTo(pos, target, animate) {
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone();
    if (!animate) { this.camera.position.copy(pos); this.controls.target.copy(target); this.dirty(); return; }
    this.anims.push({ t0: performance.now(), dur: 420, fn: (k) => {
      const e = ease(k);
      this.camera.position.lerpVectors(p0, pos, e);
      this.controls.target.lerpVectors(t0, target, e);
    } });
  }

  zoomBy(f) {
    const c = this.camera, t = this.controls.target;
    const v = c.position.clone().sub(t).multiplyScalar(f);
    this.#flyTo(t.clone().add(v), t.clone(), true);
  }

  screenshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }

  // ── 拾取与拖拽 ──
  #pick(ev) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    const meshes = [...this.items.values()].filter((r) => r.group.visible).map((r) => r.mesh || r.ghost).filter(Boolean);
    const hits = this.ray.intersectObjects(meshes, false);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.id && o.parent) o = o.parent;
      const id = o?.userData.id || [...this.items.entries()].find(([, r]) => r.ghost === h.object)?.[0];
      if (id) return { id, point: h.point };
    }
    return null;
  }
  #groundPoint(ev, y = 0) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(pl, out) ? out : null;
  }

  #bindPointer() {
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const hit = this.#pick(ev);
      down = { x: ev.clientX, y: ev.clientY, hit, moved: false };
      if (hit) {
        // 盒子和它的盖子是一组：按住盖子也是拖盒子
        let rec = this.items.get(hit.id);
        for (let k = 0; k < 6 && rec?.data?.on && this.items.get(rec.data.on); k++) rec = this.items.get(rec.data.on);
        const d = rec?.data;
        if (d && d.type !== 'BP' && !d.on && !d.locked && !this.locked) {
          const gp = this.#groundPoint(ev, 0);
          if (gp) {
            const c = this.fromWorld(gp);
            down.drag = { id: d.id, offX: d.pos.x - c.x, offY: d.pos.y - c.y, at0: [...d.at] };
            this.controls.enabled = false;
            el.setPointerCapture(ev.pointerId);
          }
        }
      }
    });
    el.addEventListener('pointermove', (ev) => {
      if (down) {
        if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) down.moved = true;
        if (down.drag && down.moved) {
          const gp = this.#groundPoint(ev, 0);
          if (gp) {
            const c = this.fromWorld(gp);
            const rec = this.items.get(down.drag.id);
            const d = rec.data;
            const cx = c.x + down.drag.offX, cy = c.y + down.drag.offY;
            const col = Math.max(0, Math.round(cx / G - d.size.gx / 2)), row = Math.max(0, Math.round(cy / G - d.size.gy / 2));
            if (col !== d.at[0] || row !== d.at[1]) this.emit('drag', down.drag.id, [col, row]);
          }
          el.style.cursor = 'grabbing';
        }
        return;
      }
      const hit = this.#pick(ev);
      this.hover(hit?.id || null);
      this.emit('hover', hit?.id || null);
      el.style.cursor = hit ? (this.locked || this.items.get(hit.id)?.data?.type === 'BP' ? 'pointer' : 'grab') : 'default';
    });
    const up = (ev) => {
      if (!down) return;
      this.controls.enabled = true;
      if (down.drag && down.moved) this.emit('dragend', down.drag.id);
      // 第四个参数：点中位置（核心坐标，mm），用来判断点在盒子的哪一格
      if (!down.moved) this.emit('pick', down.hit?.id || null, ev, down.hit ? this.fromWorld(down.hit.point) : null);
      down = null;
      el.style.cursor = 'default';
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('dblclick', (ev) => { const hit = this.#pick(ev); this.view(this.viewKind || 'persp', hit?.id || null); });
    el.addEventListener('pointerleave', () => { this.hover(null); this.emit('hover', null); });
  }

  // 零件顶面中心在画布里的屏幕坐标（相对 host）
  // 点亮盒子里的一格：格底一块色板 + 半透明光柱 + 口沿描边（描边不被遮挡），出现时呼吸两下
  // rect 是盒子局部坐标 {x0,x1,y0,y1}；id 为 null 清除
  mark(id, rect = null, color = '#0D99FF') {
    if (this.markObj) { this.markObj.parent?.remove(this.markObj); disposeGroup(this.markObj); this.markObj = null; }
    const rec = id && this.items.get(id);
    if (!rec || !rect) { this.dirty(); return; }
    const d = rec.data;
    const gz = d.type === 'TP' ? Math.max(2, d.params.gz || 2) : d.params.gz || 2;
    const z0 = SYS.baseH + 0.35, z1 = gz * SYS.H;
    const w = Math.max(2, rect.x1 - rect.x0 - 0.8), h = Math.max(2, rect.y1 - rect.y0 - 0.8);
    const cx = (rect.x0 + rect.x1) / 2, cy = (rect.y0 + rect.y1) / 2;
    const r = Math.min(1.6, w / 4, h / 4);
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2); shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const g = new THREE.Group();
    g.position.set(cx, cy, 0);
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
    floor.position.z = z0;
    const col = new THREE.Mesh(new THREE.BoxGeometry(w, h, z1 - z0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    col.position.z = (z0 + z1) / 2;
    const pts = shape.getPoints(6).map((p) => new THREE.Vector3(p.x, p.y, z1 + 0.05));
    // 描边固定用选中蓝：浅色物料（柠檬、象牙白）在浅色盒子上也看得清
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#0D99FF', transparent: true, opacity: 0.95, depthTest: false }));
    ring.renderOrder = 10;
    for (const o of [floor, col, ring]) { o.raycast = () => {}; g.add(o); }
    rec.group.add(g);
    this.markObj = g;
    this.anims.push({ t0: performance.now(), dur: 1600, fn: (k) => {
      const pulse = 0.5 - 0.5 * Math.cos(k * Math.PI * 4);
      floor.material.opacity = 0.35 + 0.4 * pulse * (1 - k) + 0.25 * k;
      col.material.opacity = 0.1 + 0.2 * pulse * (1 - k);
    } });
    this.dirty();
  }

  screenOf(id) {
    const b = this.bounds(id);
    if (!this.items.get(id)) return null;
    const c = b.getCenter(new THREE.Vector3());
    c.y = b.max.y;
    const p = this.#proj(c);
    const corners = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.max.z]].map(([x, z]) => this.#proj(new THREE.Vector3(x, b.max.y, z)));
    const r = Math.max(...corners.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
    return { x: p.x, y: p.y, r, ok: p.ok };
  }

  // ── 叠加层：尺寸标注 + 棋盘坐标 + 名称标签 ──
  #proj(v) {
    const p = v.clone().project(this.camera);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, ok: p.z < 1 };
  }
  #overlay() {
    const o = this.overlay;
    let html = '';
    // 棋盘坐标
    if (this.flags.rulers && this.hasPlate) {
      const [gx, gy] = this.plateCells;
      const sel = this.items.get(this.sel)?.data;
      const selCols = sel && !sel.on && sel.type !== 'BP' ? [sel.at[0], sel.at[0] + sel.size.gx - 1] : null;
      const selRows = sel && !sel.on && sel.type !== 'BP' ? [sel.at[1], sel.at[1] + sel.size.gy - 1] : null;
      for (let i = 0; i < gx; i++) {
        const p = this.#proj(this.toWorld((i + 0.5) * G, -9, 0));
        if (!p.ok) continue;
        const on = selCols && i >= selCols[0] && i <= selCols[1];
        html += `<div class="ruler${on ? ' on' : ''}" style="transform:translate(${p.x}px,${p.y}px)">${colLetter(i)}</div>`;
      }
      for (let j = 0; j < gy; j++) {
        const p = this.#proj(this.toWorld(-9, (j + 0.5) * G, 0));
        if (!p.ok) continue;
        const on = selRows && j >= selRows[0] && j <= selRows[1];
        html += `<div class="ruler${on ? ' on' : ''}" style="transform:translate(${p.x}px,${p.y}px)">${j + 1}</div>`;
      }
    }
    html += this.#chips();
    if (this.groups) {
      for (const g of this.groups) {
        const p = this.#proj(this.toWorld(g.x0, g.y0 - 12, 0));
        if (!p.ok) continue;
        html += `<div class="set-tag${g.cur ? ' cur' : ''}" data-group="${escH(g.name)}" style="transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)"><b>${escH(g.letter)}</b>${escH(g.title)}${g.sub ? `<span>${escH(g.sub)}</span>` : ''}</div>`;
      }
    }
    const rec = this.items.get(this.sel);
    if (rec && rec.data && rec.group.visible) {
      const d = rec.data;
      const z0 = rec.group.position.z;
      const x0 = d.pos.x - d.size.W / 2, x1 = d.pos.x + d.size.W / 2, y0 = d.pos.y - d.size.D / 2, y1 = d.pos.y + d.size.D / 2, z1 = z0 + d.top;
      // 名称标签（Figma 画框名）
      const tl = this.#proj(this.toWorld(x0, y1, z1));
      if (tl.ok) html += `<div class="frame-tag" style="transform:translate(${tl.x}px,${tl.y}px)"><b>${d.address}</b>${d.code}</div>`;
      if (this.flags.dims) {
        const off = 7;
        html += this.#dim(this.toWorld(x0, y0 - off, z0), this.toWorld(x1, y0 - off, z0), d.size.W);
        html += this.#dim(this.toWorld(x1 + off, y0, z0), this.toWorld(x1 + off, y1, z0), d.size.D);
        html += this.#dim(this.toWorld(x1 + off * 0.7, y0 - off * 0.7, z0), this.toWorld(x1 + off * 0.7, y0 - off * 0.7, z1), d.top);
      }
    }
    o.innerHTML = html;
  }
  // 开着盖的盒子：每格上面浮一个物料签（值 + 数量 + 种类色点）；格子在屏幕上太小就只画色点
  #chips() {
    if (!this.contents?.size) return '';
    let html = '';
    for (const [boxId, cells] of this.contents) {
      const rec = this.items.get(boxId);
      if (!rec || !rec.group.visible || rec.lifted || !this.isOpen(boxId)) continue;
      const d = rec.data, gp = rec.group.position;
      const z = gp.z + (d.type === 'BX' && d.params.hinge ? d.top - SYS.hinge.T : d.top) + 0.5;
      for (const c of cells) {
        const r = c.rect, cy = gp.y + (r.y0 + r.y1) / 2;
        const p = this.#proj(this.toWorld(gp.x + (r.x0 + r.x1) / 2, cy, z));
        if (!p.ok) continue;
        const a = this.#proj(this.toWorld(gp.x + r.x0, cy, z)), b = this.#proj(this.toWorld(gp.x + r.x1, cy, z));
        const w = Math.hypot(b.x - a.x, b.y - a.y);
        if (w < 15) continue;
        const m = c.mats[0], more = c.mats.length - 1;
        const on = c.mats.some((x) => x.id === this.chipSel);
        const small = w < 40;
        const cls = `chip${small ? ' dot' : ''}${m.slot ? ' slot' : ''}${on ? ' on' : ''}`;
        const tip = c.mats.map((x) => `${x.value || '—'}${x.qty != null ? ` ×${x.qty}` : ''}${x.pkg ? ` ${x.pkg}` : ''}`).join(' / ');
        const body = small ? '' : `<span>${escH(m.value || '—')}</span>${m.qty != null ? `<em>${fmtQty(m.qty)}</em>` : ''}${more > 0 ? `<em>+${more}</em>` : ''}`;
        html += `<div class="${cls}" data-chip="${escH(m.id)}" data-box="${escH(boxId)}" title="${escH(tip)}" style="transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px);--c:${m.color};--w:${Math.max(16, w - 4).toFixed(0)}px"><i></i>${body}</div>`;
      }
    }
    return html;
  }
  #dim(a, b, val) {
    const p = this.#proj(a), q = this.#proj(b);
    if (!p.ok || !q.ok) return '';
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < 18) return '';
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    return `<div class="dim" style="width:${len}px;transform:translate(${p.x}px,${p.y}px) rotate(${ang}rad)"></div>` +
      `<div class="dim-label" style="transform:translate(${mx}px,${my}px)">${+val.toFixed(2)}</div>`;
  }
}

function edgeColor(hex) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.7), Math.max(0.08, hsl.l * 0.42));
}
function disposeGroup(g) {
  g.traverse((o) => { o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}
