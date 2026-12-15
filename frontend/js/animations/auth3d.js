/**
 * TrailBite Auth Pages 3D Scene (Desktop >= 920px only)
 * - Lazy-loaded AFTER the auth form is mounted and interactive.
 * - Floating 3D food: separated-layer burger, pizza slice, coffee cup, fries,
 *   cherry tomato, basil leaf, and red chilli with warm lighting + steam particles.
 * - Curved dotted route at the bottom with an animated 3D delivery scooter
 *   and a faint glowing trail looping continuously.
 * - Capped at 60fps, pixel ratio <= 2, pauses on hidden tab, disposes on exit.
 * - Falls back to static SVG art + gradient when WebGL is unavailable,
 *   device is low-powered, or `prefers-reduced-motion` is enabled.
 */

import { prefersReducedMotion } from "/js/animations/effects.js";

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function isLowPowerDevice() {
  const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 4;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  const lowMem = typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2;
  return cores <= 2 || saveData || lowMem;
}

function createSoftGlowTexture(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.4, "rgba(255, 255, 255, 0.55)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildBurger(THREE) {
  const group = new THREE.Group();

  const bunMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.55, metalness: 0.04 });
  const sesameMat = new THREE.MeshStandardMaterial({ color: 0xfaf6f0, roughness: 0.4 });
  const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x6ebe82, roughness: 0.5 });
  const tomatoMat = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.35 });
  const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.32 });
  const pattyMat = new THREE.MeshStandardMaterial({ color: 0x4b2b1f, roughness: 0.72 });

  const bottomBun = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.84, 0.28, 32), bunMat);
  bottomBun.position.y = -0.92;
  group.add(bottomBun);

  const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.3, 32), pattyMat);
  patty.position.y = -0.44;
  group.add(patty);

  const cheese = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.42), cheeseMat);
  cheese.position.y = -0.06;
  cheese.rotation.y = Math.PI / 5;
  group.add(cheese);

  const tomato = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.14, 28), tomatoMat);
  tomato.position.y = 0.28;
  group.add(tomato);

  const lettuce = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.17, 12, 28), lettuceMat);
  lettuce.rotation.x = Math.PI / 2;
  lettuce.position.y = 0.58;
  group.add(lettuce);

  const topBun = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
    bunMat
  );
  topBun.position.y = 0.88;
  group.add(topBun);

  // Sesame seeds
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const radius = 0.42 + (i % 2) * 0.18;
    const seed = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), sesameMat);
    seed.scale.set(1.3, 0.6, 0.9);
    seed.position.set(Math.cos(angle) * radius, 1.42 - radius * 0.34, Math.sin(angle) * radius);
    group.add(seed);
  }

  group.scale.setScalar(0.85);
  return group;
}

function buildPizzaSlice(THREE) {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(0, 0.95);
  shape.lineTo(-0.72, -0.78);
  shape.quadraticCurveTo(0, -0.96, 0.72, -0.78);
  shape.closePath();

  const cheeseGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
  });
  cheeseGeo.center();

  const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.38 });
  const crustMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.65 });
  const pepperoniMat = new THREE.MeshStandardMaterial({ color: 0xb83d10, roughness: 0.42 });
  const herbMat = new THREE.MeshStandardMaterial({ color: 0x6ebe82, roughness: 0.5 });

  const base = new THREE.Mesh(cheeseGeo, cheeseMat);
  group.add(base);

  const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.54, 16), crustMat);
  crust.rotation.z = Math.PI / 2;
  crust.position.set(0, -0.84, 0);
  group.add(crust);

  const pepCoords = [
    [0, 0.25],
    [-0.25, -0.24],
    [0.24, -0.32],
  ];
  pepCoords.forEach(([px, py]) => {
    const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 18), pepperoniMat);
    pep.rotation.x = Math.PI / 2;
    pep.position.set(px, py, 0.09);
    group.add(pep);
  });

  const basil = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), herbMat);
  basil.scale.set(1.4, 0.7, 0.35);
  basil.position.set(-0.08, -0.02, 0.11);
  group.add(basil);

  group.scale.setScalar(0.66);
  return group;
}

function buildCoffeeCup(THREE) {
  const group = new THREE.Group();

  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.48 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xb83d10, roughness: 0.55 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x3f3931, roughness: 0.45 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 1.05, 24), cupMat);
  group.add(body);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.34, 0.44, 24), sleeveMat);
  sleeve.position.y = -0.04;
  group.add(sleeve);

  const lidRim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.44, 0.11, 24), lidMat);
  lidRim.position.y = 0.56;
  group.add(lidRim);

  const lidCap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.43, 0.12, 24), lidMat);
  lidCap.position.y = 0.65;
  group.add(lidCap);

  group.scale.setScalar(0.75);
  return group;
}

function buildFries(THREE) {
  const group = new THREE.Group();

  const boxMat = new THREE.MeshStandardMaterial({ color: 0xb83d10, roughness: 0.48 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.4 });
  const fryMat = new THREE.MeshStandardMaterial({ color: 0xf5c056, roughness: 0.45 });

  const carton = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.68, 0.36), boxMat);
  carton.position.y = -0.18;
  group.add(carton);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.38), bandMat);
  stripe.position.y = -0.14;
  group.add(stripe);

  const fryOffsets = [-0.24, -0.15, -0.05, 0.05, 0.15, 0.24];
  fryOffsets.forEach((fx, idx) => {
    const h = 0.72 + (idx % 3) * 0.12;
    const fry = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), fryMat);
    fry.position.set(fx, 0.26 + (idx % 2) * 0.06, (idx % 2 === 0 ? 1 : -1) * 0.05);
    fry.rotation.z = -fx * 0.48;
    group.add(fry);
  });

  group.scale.setScalar(0.72);
  return group;
}

function buildTomato(THREE) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 18, 16),
    new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.35 })
  );
  body.scale.set(1.08, 0.9, 1.08);
  group.add(body);

  const stem = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.12, 6),
    new THREE.MeshStandardMaterial({ color: 0x5da271, roughness: 0.55 })
  );
  stem.position.y = 0.24;
  group.add(stem);
  return group;
}

function buildLeaf(THREE) {
  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x6ebe82, roughness: 0.45 })
  );
  leaf.scale.set(1.5, 0.6, 0.18);
  return leaf;
}

function buildChilli(THREE) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.55, 14),
    new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.32 })
  );
  body.rotation.z = Math.PI * 0.82;
  group.add(body);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: 0x5da271, roughness: 0.6 })
  );
  stem.position.set(-0.18, 0.24, 0);
  stem.rotation.z = 0.55;
  group.add(stem);
  return group;
}

function buildMiniScooter(THREE) {
  const scooter = new THREE.Group();

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1915, roughness: 0.7 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf4a236,
    emissive: 0xf4a236,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.4 });
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xb83d10,
    emissive: 0xb83d10,
    emissiveIntensity: 0.2,
    roughness: 0.45,
  });

  [-0.28, 0.28].forEach((wx) => {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.04, 10, 20), wheelMat);
    tire.position.set(wx, -0.1, 0);
    scooter.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx, -0.1, 0);
    scooter.add(rim);
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.2), bodyMat);
  deck.position.set(0, -0.02, 0);
  scooter.add(deck);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.42, 10), bodyMat);
  stem.position.set(0.24, 0.14, 0);
  stem.rotation.z = 0.25;
  scooter.add(stem);

  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf4a236 })
  );
  headlight.position.set(0.32, 0.25, 0);
  scooter.add(headlight);

  const deliveryBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.22), boxMat);
  deliveryBox.position.set(-0.24, 0.14, 0);
  scooter.add(deliveryBox);

  scooter.scale.setScalar(0.9);
  return scooter;
}

/**
 * Mount the lazy Three.js 3D scene on #authVisualStage (desktop >= 920px).
 * Returns { flyOut: () => Promise<void>, dispose: () => void }.
 */
export function initAuth3DScene(panelEl, stageEl) {
  const noopCtrl = {
    flyOut: () => Promise.resolve(),
    dispose: () => {},
  };

  if (!panelEl || !stageEl) return noopCtrl;
  if (window.innerWidth < 920) return noopCtrl;
  if (prefersReducedMotion() || !hasWebGL() || isLowPowerDevice()) return noopCtrl;

  let disposed = false;
  let rafId = null;
  let flyingOut = false;
  let flyStart = 0;
  let renderer = null;
  let scene = null;
  let resizeObserver = null;
  let canvas = null;
  const disposableResources = [];

  const cleanupListeners = [];

  const startAsync = async () => {
    try {
      const THREE = await import("https://esm.sh/three@0.169.0");
      if (disposed || !document.body.contains(stageEl)) return;

      const width = Math.max(stageEl.clientWidth, 320);
      const height = Math.max(stageEl.clientHeight, 300);

      canvas = document.createElement("canvas");
      canvas.className = "auth-3d-canvas";
      canvas.setAttribute("aria-hidden", "true");

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);

      scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
      camera.position.set(0, 0.15, 7.6);

      // Warm lighting for #29251F backdrop
      scene.add(new THREE.AmbientLight(0xf5efe6, 0.95));

      const warmKey = new THREE.DirectionalLight(0xffe6ba, 1.45);
      warmKey.position.set(4.5, 5.5, 5);
      scene.add(warmKey);

      const saffronRim = new THREE.PointLight(0xf4a236, 1.8, 16);
      saffronRim.position.set(-3.5, 1.8, 3);
      scene.add(saffronRim);

      const emberFill = new THREE.PointLight(0xb83d10, 1.25, 14);
      emberFill.position.set(3.2, -2.2, 2.5);
      scene.add(emberFill);

      // Food items positioned cleanly without crowding headline/brand
      const foodSpecs = [
        { mesh: buildBurger(THREE), pos: [-0.2, 0.35, 0.4], speed: 0.95, amp: 0.16, rotY: 0.35, rotX: 0.08, depth: 1.0, phase: 0 },
        { mesh: buildPizzaSlice(THREE), pos: [-1.85, 1.25, -0.35], speed: 1.15, amp: 0.2, rotY: -0.45, rotX: 0.18, depth: 0.75, phase: 1.2 },
        { mesh: buildCoffeeCup(THREE), pos: [1.78, 1.05, -0.25], speed: 0.85, amp: 0.15, rotY: 0.38, rotX: -0.1, depth: 0.8, phase: 2.3 },
        { mesh: buildFries(THREE), pos: [1.72, -0.82, 0.1], speed: 1.08, amp: 0.17, rotY: -0.32, rotX: 0.12, depth: 0.9, phase: 3.1 },
        { mesh: buildTomato(THREE), pos: [-1.85, -0.65, 0.35], speed: 1.35, amp: 0.19, rotY: 0.55, rotX: 0.25, depth: 1.15, phase: 0.7 },
        { mesh: buildLeaf(THREE), pos: [-0.95, 1.58, 0.25], speed: 1.25, amp: 0.14, rotY: 0.65, rotX: 0.4, depth: 1.1, phase: 2.8 },
        { mesh: buildChilli(THREE), pos: [0.85, 1.62, -0.1], speed: 1.22, amp: 0.16, rotY: -0.5, rotX: 0.3, depth: 0.95, phase: 4.1 },
      ];

      foodSpecs.forEach((item) => {
        item.mesh.position.set(...item.pos);
        item.flyVel = new THREE.Vector3(
          (item.pos[0] >= 0 ? 1 : -1) * (4.5 + Math.random() * 2.5),
          2.8 + Math.random() * 2.4,
          1.5 + Math.random() * 2.0
        );
        scene.add(item.mesh);
      });

      // Soft orange & cream steam particles drifting upward
      const glowTexture = createSoftGlowTexture(THREE);
      disposableResources.push(glowTexture);

      const particleCount = 46;
      const pPositions = new Float32Array(particleCount * 3);
      const pColors = new Float32Array(particleCount * 3);
      const pSpeeds = new Float32Array(particleCount);
      const cream = new THREE.Color(0xf5efe6);
      const orange = new THREE.Color(0xf4a236);

      for (let i = 0; i < particleCount; i += 1) {
        pPositions[i * 3] = (Math.random() - 0.5) * 5.6;
        pPositions[i * 3 + 1] = (Math.random() - 0.5) * 4.8;
        pPositions[i * 3 + 2] = (Math.random() - 0.5) * 2.2 - 0.4;
        pSpeeds[i] = 0.28 + Math.random() * 0.42;
        const c = i % 2 === 0 ? orange : cream;
        pColors[i * 3] = c.r;
        pColors[i * 3 + 1] = c.g;
        pColors[i * 3 + 2] = c.b;
      }

      const steamGeo = new THREE.BufferGeometry();
      steamGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
      steamGeo.setAttribute("color", new THREE.BufferAttribute(pColors, 3));
      const steamMat = new THREE.PointsMaterial({
        size: 0.24,
        map: glowTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const steamPoints = new THREE.Points(steamGeo, steamMat);
      scene.add(steamPoints);
      disposableResources.push(steamGeo, steamMat);

      // Bottom curved dotted route + looping scooter + faint glowing trail
      const routeCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-2.85, -2.02, 0.2),
        new THREE.Vector3(0, -1.62, 0.35),
        new THREE.Vector3(2.85, -2.02, 0.2)
      );
      const dotPoints = routeCurve.getPoints(34);
      const routeGeo = new THREE.BufferGeometry().setFromPoints(dotPoints);
      const routeMat = new THREE.PointsMaterial({
        size: 0.11,
        map: glowTexture,
        color: 0xf4a236,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      scene.add(new THREE.Points(routeGeo, routeMat));
      disposableResources.push(routeGeo, routeMat);

      // Glowing trail behind scooter
      const trailLen = 14;
      const trailPositions = new Float32Array(trailLen * 3);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
      const trailMat = new THREE.PointsMaterial({
        size: 0.2,
        map: glowTexture,
        color: 0xf4a236,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      scene.add(new THREE.Points(trailGeo, trailMat));
      disposableResources.push(trailGeo, trailMat);

      const scooter = buildMiniScooter(THREE);
      scene.add(scooter);

      // Reveal canvas smoothly while hiding static fallback card cleanly
      stageEl.appendChild(canvas);
      const fallbackArt = stageEl.querySelector(".auth-visual-art");
      if (fallbackArt) fallbackArt.classList.add("is-3d-ready");
      requestAnimationFrame(() => {
        if (canvas) canvas.classList.add("is-visible");
      });

      // Mouse parallax tracking
      let targetMouseX = 0;
      let targetMouseY = 0;
      let currentMouseX = 0;
      let currentMouseY = 0;

      const onPointerMove = (e) => {
        const rect = panelEl.getBoundingClientRect();
        targetMouseX = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
        targetMouseY = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * -2;
      };
      const onPointerLeave = () => {
        targetMouseX = 0;
        targetMouseY = 0;
      };
      panelEl.addEventListener("pointermove", onPointerMove, { passive: true });
      panelEl.addEventListener("pointerleave", onPointerLeave, { passive: true });
      cleanupListeners.push(() => {
        panelEl.removeEventListener("pointermove", onPointerMove);
        panelEl.removeEventListener("pointerleave", onPointerLeave);
      });

      // Resize observer
      resizeObserver = new ResizeObserver(() => {
        if (!renderer || !stageEl || disposed) return;
        const w = Math.max(stageEl.clientWidth, 280);
        const h = Math.max(stageEl.clientHeight, 260);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObserver.observe(stageEl);

      // Pause rendering when tab hidden
      let paused = document.hidden;
      const onVisibilityChange = () => {
        paused = document.hidden;
        if (!paused && !disposed && rafId === null) {
          lastFrameTime = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      cleanupListeners.push(() => document.removeEventListener("visibilitychange", onVisibilityChange));

      // Animation loop capped at <= 60fps
      let lastFrameTime = performance.now();
      let elapsed = 0;
      const minFrameMs = 1000 / 60;

      function tick(now) {
        if (disposed || paused) {
          rafId = null;
          return;
        }
        rafId = requestAnimationFrame(tick);

        const dtMs = now - lastFrameTime;
        if (dtMs < minFrameMs * 0.9) return;
        const dt = Math.min(dtMs / 1000, 0.05);
        lastFrameTime = now;
        elapsed += dt;

        // Smooth mouse parallax easing
        currentMouseX += (targetMouseX - currentMouseX) * 0.08;
        currentMouseY += (targetMouseY - currentMouseY) * 0.08;

        if (!flyingOut) {
          foodSpecs.forEach((item) => {
            item.mesh.position.x = item.pos[0] + currentMouseX * 0.28 * item.depth;
            item.mesh.position.y =
              item.pos[1] +
              Math.sin(elapsed * item.speed + item.phase) * item.amp +
              currentMouseY * 0.22 * item.depth;
            item.mesh.rotation.y += item.rotY * dt;
            item.mesh.rotation.x = Math.sin(elapsed * 0.7 + item.phase) * item.rotX;
          });
        } else {
          const flyProgress = Math.min((now - flyStart) / 420, 1);
          foodSpecs.forEach((item) => {
            item.mesh.position.addScaledVector(item.flyVel, dt);
            item.mesh.rotation.y += 2.6 * dt;
            item.mesh.rotation.z += 1.4 * dt;
            const s = Math.max(0.01, 1 - flyProgress * 0.8);
            item.mesh.scale.setScalar(s);
          });
        }

        // Upward steam particles
        const posAttr = steamGeo.attributes.position;
        for (let i = 0; i < particleCount; i += 1) {
          let y = posAttr.getY(i) + pSpeeds[i] * dt;
          let x = posAttr.getX(i) + Math.sin(elapsed + i) * 0.0025;
          if (y > 2.6) {
            y = -2.4;
            x = (Math.random() - 0.5) * 5.6;
          }
          posAttr.setXY(i, x, y);
        }
        posAttr.needsUpdate = true;

        // Scooter along curved dotted route
        const t = (elapsed * 0.18) % 1;
        const pos = routeCurve.getPointAt(t);
        const tangent = routeCurve.getTangentAt(t);
        scooter.position.set(pos.x, pos.y + 0.14, pos.z);
        scooter.rotation.z = Math.atan2(tangent.y, tangent.x);

        // Glowing trail beads behind scooter
        const trailAttr = trailGeo.attributes.position;
        for (let i = 0; i < trailLen; i += 1) {
          const bt = t - i * 0.011;
          if (bt >= 0) {
            const tp = routeCurve.getPointAt(bt);
            trailAttr.setXYZ(i, tp.x, tp.y + 0.06, tp.z - 0.02);
          } else {
            trailAttr.setXYZ(i, -99, -99, -99);
          }
        }
        trailAttr.needsUpdate = true;

        renderer.render(scene, camera);
      }

      rafId = requestAnimationFrame(tick);
    } catch {
      // Gracefully keep static SVG fallback if WebGL or Three.js fails to load
    }
  };

  // Defer 3D load slightly so auth form renders & responds first
  const initTimer = setTimeout(startAsync, 70);

  return {
    flyOut: () =>
      new Promise((resolve) => {
        if (disposed || !renderer || prefersReducedMotion()) {
          resolve();
          return;
        }
        flyingOut = true;
        flyStart = performance.now();
        setTimeout(resolve, 360);
      }),
    dispose: () => {
      disposed = true;
      clearTimeout(initTimer);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      cleanupListeners.forEach((fn) => fn());
      resizeObserver?.disconnect();
      if (scene) {
        scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        });
      }
      disposableResources.forEach((r) => r.dispose?.());
      renderer?.dispose();
      canvas?.remove();
    },
  };
}
