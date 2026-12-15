/**
 * Lazy-loaded Three.js 3D Layered Burger Hero with instant SVG fallback.
 * - Loads Three.js only when #hero3dStage enters the viewport.
 * - Caps devicePixelRatio <= 1.5 for smooth performance on mid-range phones.
 * - Reacts to mouse tilt and separates burger layers on GSAP ScrollTrigger scroll.
 * - Respects `prefers-reduced-motion` and falls back to the SVG stack if WebGL fails.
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

function attachSvgScrollAndMouseFallback(stageEl) {
  if (prefersReducedMotion()) return;
  const svg = stageEl.querySelector(".burger-svg-fallback");
  const layers = stageEl.querySelectorAll(".burger-layer");
  if (!svg || !layers.length) return;

  stageEl.addEventListener("mousemove", (e) => {
    const r = stageEl.getBoundingClientRect();
    const rx = ((e.clientY - r.top) / r.height - 0.5) * -10;
    const ry = ((e.clientX - r.left) / r.width - 0.5) * 14;
    svg.style.transform = `perspective(600px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg)`;
  });
  stageEl.addEventListener("mouseleave", () => {
    svg.style.transform = "";
  });

  const onScroll = () => {
    const rect = stageEl.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (window.innerHeight * 0.55 - rect.top) / 420));
    layers.forEach((layer) => {
      const shift = Number(layer.getAttribute("data-shift") || 0);
      layer.style.transform = `translateY(${(shift * progress).toFixed(1)}px)`;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
}

export function initHero3DBurger(stageEl) {
  if (!stageEl) return;

  // Always keep SVG fallback interactive immediately
  attachSvgScrollAndMouseFallback(stageEl);

  if (prefersReducedMotion() || !hasWebGL()) return;

  const observer = new IntersectionObserver(
    async (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();

      try {
        const THREE = await import("https://esm.sh/three@0.169.0");
        const canvas = document.createElement("canvas");
        canvas.className = "hero-3d-canvas";
        canvas.setAttribute("aria-hidden", "true");

        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          38,
          stageEl.clientWidth / Math.max(stageEl.clientHeight, 1),
          0.1,
          50
        );
        camera.position.set(0, 1.2, 6.4);

        scene.add(new THREE.AmbientLight(0xf5efe6, 0.95));
        const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
        keyLight.position.set(3, 5, 4);
        scene.add(keyLight);

        const burgerGroup = new THREE.Group();
        scene.add(burgerGroup);

        // Stylized low-poly layers (bottom to top)
        const layers = [
          {
            mesh: new THREE.Mesh(
              new THREE.CylinderGeometry(1.35, 1.25, 0.42, 32),
              new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.7 })
            ),
            baseY: -0.95,
            spread: -1.15,
          },
          {
            mesh: new THREE.Mesh(
              new THREE.CylinderGeometry(1.42, 1.42, 0.36, 32),
              new THREE.MeshStandardMaterial({ color: 0x4b2b1f, roughness: 0.85 })
            ),
            baseY: -0.45,
            spread: -0.55,
          },
          {
            mesh: new THREE.Mesh(
              new THREE.BoxGeometry(2.35, 0.12, 2.35),
              new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.45 })
            ),
            baseY: -0.15,
            spread: 0.0,
          },
          {
            mesh: new THREE.Mesh(
              new THREE.CylinderGeometry(1.38, 1.38, 0.18, 24),
              new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.5 })
            ),
            baseY: 0.08,
            spread: 0.48,
          },
          {
            mesh: new THREE.Mesh(
              new THREE.TorusGeometry(1.05, 0.24, 12, 28),
              new THREE.MeshStandardMaterial({ color: 0x5da271, roughness: 0.65 })
            ),
            baseY: 0.34,
            spread: 0.92,
            rotateX: Math.PI / 2,
          },
          {
            mesh: new THREE.Mesh(
              new THREE.SphereGeometry(1.36, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
              new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.65 })
            ),
            baseY: 0.52,
            spread: 1.45,
          },
        ];

        layers.forEach((l) => {
          l.mesh.position.y = l.baseY;
          if (l.rotateX) l.mesh.rotation.x = l.rotateX;
          burgerGroup.add(l.mesh);
        });

        // Swap SVG fallback for live 3D canvas seamlessly
        const svgFallback = stageEl.querySelector(".burger-svg-fallback");
        if (svgFallback) svgFallback.style.opacity = "0";
        stageEl.appendChild(canvas);

        let targetRotX = 0.12;
        let targetRotY = -0.25;
        let scrollSplit = 0;

        stageEl.addEventListener("mousemove", (e) => {
          const r = stageEl.getBoundingClientRect();
          targetRotY = ((e.clientX - r.left) / r.width - 0.5) * 0.95;
          targetRotX = 0.15 + ((e.clientY - r.top) / r.height - 0.5) * 0.5;
        });

        // Use GSAP ScrollTrigger if loaded, else simple scroll listener
        if (window.gsap && window.ScrollTrigger) {
          window.gsap.registerPlugin(window.ScrollTrigger);
          window.ScrollTrigger.create({
            trigger: stageEl,
            start: "top 25%",
            end: "bottom top",
            scrub: true,
            onUpdate: (self) => {
              scrollSplit = self.progress;
            },
          });
        } else {
          window.addEventListener(
            "scroll",
            () => {
              const rect = stageEl.getBoundingClientRect();
              scrollSplit = Math.max(0, Math.min(1, (window.innerHeight * 0.45 - rect.top) / 420));
            },
            { passive: true }
          );
        }

        const resizeObserver = new ResizeObserver(() => {
          if (!stageEl.clientWidth || !stageEl.clientHeight) return;
          camera.aspect = stageEl.clientWidth / stageEl.clientHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);
        });
        resizeObserver.observe(stageEl);

        const renderLoop = () => {
          if (!document.body.contains(canvas)) {
            resizeObserver.disconnect();
            renderer.dispose();
            return;
          }
          burgerGroup.rotation.y += (targetRotY - burgerGroup.rotation.y) * 0.08 + 0.003;
          burgerGroup.rotation.x += (targetRotX - burgerGroup.rotation.x) * 0.08;
          layers.forEach((l) => {
            const goalY = l.baseY + l.spread * scrollSplit;
            l.mesh.position.y += (goalY - l.mesh.position.y) * 0.12;
          });
          renderer.render(scene, camera);
          requestAnimationFrame(renderLoop);
        };
        requestAnimationFrame(renderLoop);
      } catch {
        // Keep clean SVG fallback silently if CDN/Three.js fails offline
      }
    },
    { threshold: 0.15 }
  );

  observer.observe(stageEl);
}
