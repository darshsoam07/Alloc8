import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RotateCcw } from "lucide-react";

type Props = {
  teamTotals: Record<string, string>;
  gpuTotalUsd: string;
  unattributedUsd: string;
};

const SCAN_DURATION = 3.4;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function easeOutPow(t: number): number {
  return 1 - Math.pow(1 - t, 1.35);
}

const SOLID_VERTEX = `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SOLID_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec3 uScanOrigin;
  uniform float uScanRadius;
  uniform float uScanEnabled;
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  bool unscanned(vec3 wp, float lag) {
    if (uScanEnabled < 0.5) return false;
    float wobble =
      sin(wp.y * 0.28 + wp.x * 0.19) * 0.32 +
      sin(wp.z * 0.41 + wp.y * 0.23) * 0.16;
    return distance(wp, uScanOrigin) > uScanRadius - lag + wobble;
  }

  void main() {
    if (unscanned(vWorldPos, 1.65)) discard;
    float rim = 1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.25, 0.96)));
    vec3 col = mix(uColor, vec3(0.95, 0.96, 0.98), rim * 0.18);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const WIRE_VERTEX = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WIRE_FRAGMENT = `
  uniform vec3 uColor;
  uniform vec3 uScanOrigin;
  uniform float uScanRadius;
  uniform float uWireOpacity;
  varying vec3 vWorldPos;

  void main() {
    float dist = distance(vWorldPos, uScanOrigin);
    float rim = exp(-pow((dist - uScanRadius) / 0.85, 2.0));
    float trail = smoothstep(uScanRadius, uScanRadius - 4.2, dist);
    float alpha = (rim * 1.45 + trail * 0.28) * uWireOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.95));
  }
`;

export function TopologyCanvas({ teamTotals, gpuTotalUsd, unattributedUsd }: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const replayFnRef = useRef<(() => void) | null>(null);
  const [scanStatus, setScanStatus] = useState("Topology scan ready");
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const isCoarse = window.matchMedia("(pointer: coarse)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    camera.position.set(0, 1.35, 9.8);

    const root = new THREE.Group();
    root.position.set(-0.28, 0.16, 0);
    root.rotation.set(0.36, -0.44, 0.02);
    scene.add(root);

    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();
    root.add(farGroup);
    root.add(nearGroup);

    // Shared world-space scan conductor uniforms
    const scanOrigin = new THREE.Vector3(-4.6, -2.5, -2.2);
    const uScanRadius = { value: 0 };
    const uScanEnabled = { value: 1.0 };
    const uWireOpacity = { value: 1.0 };

    const disposables: Array<{ dispose: () => void }> = [];
    const cageMeshes: THREE.LineSegments[] = [];
    const solidMats: THREE.ShaderMaterial[] = [];

    const makeSolidMat = (hex: number, opacity: number) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: SOLID_VERTEX,
        fragmentShader: SOLID_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uOpacity: { value: opacity },
          uScanOrigin: { value: scanOrigin },
          uScanRadius,
          uScanEnabled,
        },
        transparent: true,
        depthWrite: false,
      });
      solidMats.push(m);
      disposables.push(m);
      return m;
    };

    const makeCageMat = (hex: number) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: WIRE_VERTEX,
        fragmentShader: WIRE_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uScanOrigin: { value: scanOrigin },
          uScanRadius,
          uWireOpacity,
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      disposables.push(m);
      return m;
    };

    const buildCage = (geom: THREE.BufferGeometry, color: number, parent: THREE.Object3D, pos: THREE.Vector3) => {
      const edges = new THREE.EdgesGeometry(geom);
      const wire = new THREE.LineSegments(edges, makeCageMat(color));
      wire.position.copy(pos);
      parent.add(wire);
      cageMeshes.push(wire);
      disposables.push(edges);
      return wire;
    };

    // Permanent subtle architectural hairline edge helper
    const addHairline = (geom: THREE.BufferGeometry, parent: THREE.Object3D, pos: THREE.Vector3, hex: number, opacity: number) => {
      const edges = new THREE.EdgesGeometry(geom);
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity });
      const lines = new THREE.LineSegments(edges, mat);
      lines.position.copy(pos);
      parent.add(lines);
      disposables.push(edges, mat);
    };

    // Layer 0 (Far, top): FOCUS Billing Streams & AI Request Events plane
    const layerTopGeom = new THREE.BoxGeometry(5.2, 0.12, 3.0);
    disposables.push(layerTopGeom);
    const layerTopPos = new THREE.Vector3(0, 1.55, -0.35);
    const layerTop = new THREE.Mesh(layerTopGeom, makeSolidMat(0x181b24, 0.85));
    layerTop.position.copy(layerTopPos);
    farGroup.add(layerTop);
    addHairline(layerTopGeom, farGroup, layerTopPos, 0x8a93a6, 0.34);
    buildCage(layerTopGeom, 0x38bdf8, farGroup, layerTopPos);

    // Billing stream bars seated on top layer
    const sourceSpecs = [
      { x: -1.75, w: 0.72, color: 0xf3f4f6 },
      { x: -0.6, w: 0.96, color: 0x10b981 },
      { x: 0.65, w: 0.82, color: 0x38bdf8 },
      { x: 1.75, w: 0.68, color: 0xf59e0b },
    ];
    sourceSpecs.forEach((spec) => {
      const g = new THREE.BoxGeometry(spec.w, 0.16, 0.42);
      const p = new THREE.Vector3(spec.x, 1.7, -0.35);
      disposables.push(g);
      const mesh = new THREE.Mesh(g, makeSolidMat(spec.color, 0.28));
      mesh.position.copy(p);
      farGroup.add(mesh);
      addHairline(g, farGroup, p, spec.color, 0.65);
    });

    // Layer 1 (Mid): Shared GPU Cluster (gpu-node-01 & gpu-node-02)
    const gpuPlaneGeom = new THREE.BoxGeometry(4.4, 0.12, 2.5);
    disposables.push(gpuPlaneGeom);
    const gpuPlanePos = new THREE.Vector3(0, 0.05, 0);
    const gpuPlane = new THREE.Mesh(gpuPlaneGeom, makeSolidMat(0x11131a, 0.9));
    gpuPlane.position.copy(gpuPlanePos);
    nearGroup.add(gpuPlane);
    addHairline(gpuPlaneGeom, nearGroup, gpuPlanePos, 0x38bdf8, 0.42);
    buildCage(gpuPlaneGeom, 0x10b981, nearGroup, gpuPlanePos);

    // Two physical GPU node wire cages (gpu-node-01 healthy emerald, gpu-node-02 idle warning amber)
    const nodeSpecs = [
      { x: -1.05, color: 0x10b981, h: 0.46 }, // gpu-node-01 (~60% util)
      { x: 1.05, color: 0xf59e0b, h: 0.2 },   // gpu-node-02 (idle warning ~3.6% avg during window)
    ];
    nodeSpecs.forEach((n) => {
      const ng = new THREE.BoxGeometry(1.5, n.h, 1.45);
      const np = new THREE.Vector3(n.x, 0.12 + n.h / 2, 0);
      disposables.push(ng);
      const nodeMesh = new THREE.Mesh(ng, makeSolidMat(n.color, 0.2));
      nodeMesh.position.copy(np);
      nearGroup.add(nodeMesh);
      addHairline(ng, nearGroup, np, n.color, 0.78);
      buildCage(ng, n.color, nearGroup, np);
    });

    // Layer 2 (Bottom): Team Allocation Ledger (support-ai, search, platform, unallocated)
    const ledgerGeom = new THREE.BoxGeometry(5.5, 0.12, 3.2);
    disposables.push(ledgerGeom);
    const ledgerPos = new THREE.Vector3(0, -1.5, 0.35);
    const ledgerPlane = new THREE.Mesh(ledgerGeom, makeSolidMat(0x11131a, 0.9));
    ledgerPlane.position.copy(ledgerPos);
    nearGroup.add(ledgerPlane);
    addHairline(ledgerGeom, nearGroup, ledgerPos, 0x8a93a6, 0.32);
    buildCage(ledgerGeom, 0x10b981, nearGroup, ledgerPos);

    const bucketSpecs = [
      { x: -1.85, w: 1.05, h: 0.52, color: 0x10b981 }, // support-ai
      { x: -0.62, w: 0.95, h: 0.42, color: 0x10b981 }, // search
      { x: 0.58, w: 0.85, h: 0.28, color: 0x10b981 },  // platform
      { x: 1.82, w: 0.85, h: 0.26, color: 0x38bdf8 },  // unallocated (unattributed_spend)
    ];
    bucketSpecs.forEach((b) => {
      const bg = new THREE.BoxGeometry(b.w, b.h, 1.35);
      const bp = new THREE.Vector3(b.x, -1.44 + b.h / 2, 0.35);
      disposables.push(bg);
      const bMesh = new THREE.Mesh(bg, makeSolidMat(b.color, 0.22));
      bMesh.position.copy(bp);
      nearGroup.add(bMesh);
      addHairline(bg, nearGroup, bp, b.color, 0.72);
    });

    // Routed vertical connector lines showing deterministic zero-leakage flow
    const flowLineMatEmerald = new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.42 });
    const flowLineMatSky = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
    disposables.push(flowLineMatEmerald, flowLineMatSky);

    const flowRoutes: Array<[THREE.Vector3[], THREE.LineBasicMaterial]> = [
      [[new THREE.Vector3(-1.75, 1.49, -0.35), new THREE.Vector3(-1.75, 0.75, -0.15), new THREE.Vector3(-1.05, 0.12, 0)], flowLineMatEmerald],
      [[new THREE.Vector3(-0.6, 1.49, -0.35), new THREE.Vector3(-0.6, 0.82, -0.15), new THREE.Vector3(-1.05, 0.12, 0)], flowLineMatEmerald],
      [[new THREE.Vector3(0.65, 1.49, -0.35), new THREE.Vector3(0.65, 0.85, -0.12), new THREE.Vector3(1.05, 0.12, 0)], flowLineMatSky],
      [[new THREE.Vector3(-1.05, 0.0, 0), new THREE.Vector3(-1.85, -0.82, 0.2), new THREE.Vector3(-1.85, -1.44, 0.35)], flowLineMatEmerald],
      [[new THREE.Vector3(-1.05, 0.0, 0), new THREE.Vector3(-0.62, -0.82, 0.2), new THREE.Vector3(-0.62, -1.44, 0.35)], flowLineMatEmerald],
      [[new THREE.Vector3(1.05, 0.0, 0), new THREE.Vector3(0.58, -0.82, 0.2), new THREE.Vector3(0.58, -1.44, 0.35)], flowLineMatEmerald],
      [[new THREE.Vector3(1.75, 1.49, -0.35), new THREE.Vector3(1.82, -0.25, 0.15), new THREE.Vector3(1.82, -1.44, 0.35)], flowLineMatSky],
    ];
    flowRoutes.forEach(([pts, mat]) => {
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(g);
      nearGroup.add(new THREE.Line(g, mat));
    });

    // Subtle moving data pulse beads (only animated when reduced motion is off)
    const pulseGeom = new THREE.SphereGeometry(0.055, 8, 8);
    const pulseMatEmerald = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const pulseMatSky = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    disposables.push(pulseGeom, pulseMatEmerald, pulseMatSky);

    const curves = flowRoutes.map(([pts]) => new THREE.CatmullRomCurve3(pts));
    const pulses = curves.map((curve, idx) => {
      const mesh = new THREE.Mesh(pulseGeom, idx === 2 || idx === 6 ? pulseMatSky : pulseMatEmerald);
      nearGroup.add(mesh);
      return { mesh, curve, offset: idx * 0.17, speed: 0.28 + (idx % 3) * 0.06 };
    });

    let maxRadius = 11.5;

    const recomputeReach = () => {
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const corners = [
        new THREE.Vector3(box.min.x, box.min.y, box.min.z),
        new THREE.Vector3(box.max.x, box.min.y, box.min.z),
        new THREE.Vector3(box.min.x, box.max.y, box.min.z),
        new THREE.Vector3(box.max.x, box.max.y, box.min.z),
        new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y, box.max.z),
        new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      ];
      maxRadius = Math.max(...corners.map((c) => c.distanceTo(scanOrigin))) + 2.1;
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      renderer.setSize(rect.width, rect.height, false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      camera.aspect = rect.width / rect.height;
      camera.position.z = rect.width < 520 ? 12.8 : 10.6;
      camera.updateProjectionMatrix();
      recomputeReach();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();

    // Pointer target state (zero layout reads in pointermove)
    const target = { x: 0, y: 0 };
    const smooth = { x: 0, y: 0 };

    const onPointerMove = (e: PointerEvent) => {
      if (isCoarse || e.pointerType === "touch") return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      target.x = (e.clientX / vw) * 2 - 1;
      target.y = (e.clientY / vh) * 2 - 1;
    };
    const onPointerLeave = () => {
      target.x = 0;
      target.y = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);

    let rafId = 0;
    let lastTime = performance.now();
    let scanElapsed = 0;
    let scanDone = false;
    let isVisible = true;
    let flowClock = 0;

    const applyOrbit = (sx: number, sy: number) => {
      const cx = -sx * 0.72;
      const cy = 1.35 + sy * 0.42;
      camera.position.x = cx;
      camera.position.y = cy;
      camera.lookAt(cx * 0.42, (cy - 1.35) * 0.42, 0);
      nearGroup.rotation.y = sx * 0.055;
      nearGroup.rotation.x = sy * 0.026;
      farGroup.rotation.y = sx * 0.03;
    };

    const disposeCages = () => {
      for (const cage of cageMeshes) {
        cage.parent?.remove(cage);
      }
      cageMeshes.length = 0;
    };

    const drawReducedStill = () => {
      uScanEnabled.value = 1.0;
      uScanRadius.value = maxRadius * 0.62;
      uWireOpacity.value = 0.72;
      applyOrbit(0.28, -0.12);
      pulses.forEach(({ mesh, curve, offset }) => {
        mesh.position.copy(curve.getPointAt(offset % 1));
      });
      renderer.render(scene, camera);
      setScanStatus("Static diagnostic view (reduced motion)");
    };

    const startScan = () => {
      if (prefersReduced.matches) {
        drawReducedStill();
        return;
      }
      // Restore cages if previously disposed on replay
      if (cageMeshes.length === 0) {
        buildCage(layerTopGeom, 0x38bdf8, farGroup, layerTopPos);
        buildCage(gpuPlaneGeom, 0x10b981, nearGroup, gpuPlanePos);
        nodeSpecs.forEach((n) => {
          const ng = new THREE.BoxGeometry(1.5, n.h, 1.45);
          disposables.push(ng);
          buildCage(ng, n.color, nearGroup, new THREE.Vector3(n.x, 0.12 + n.h / 2, 0));
        });
        buildCage(ledgerGeom, 0x10b981, nearGroup, ledgerPos);
      }
      scanElapsed = 0;
      scanDone = false;
      uScanEnabled.value = 1.0;
      uWireOpacity.value = 0.0;
      uScanRadius.value = 0.0;
      setScanStatus("Scanning FOCUS billing and GPU topology");
    };

    replayFnRef.current = () => {
      startScan();
      lastTime = performance.now();
    };

    const tick = (now: number) => {
      if (!isVisible || document.hidden || prefersReduced.matches) {
        rafId = 0;
        return;
      }
      const dt = Math.min(1 / 30, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Damped pointer orbit (0.055 per 60Hz frame)
      const alpha = 1 - Math.pow(1 - 0.055, dt * 60);
      smooth.x += (target.x - smooth.x) * alpha;
      smooth.y += (target.y - smooth.y) * alpha;
      applyOrbit(smooth.x, smooth.y);

      // Gentle ambient idle drift
      root.rotation.y = -0.44 + Math.sin(now * 0.00028) * 0.045;

      // Scan conductor
      if (!scanDone) {
        scanElapsed += dt;
        const t = Math.min(1, scanElapsed / SCAN_DURATION);
        uScanRadius.value = easeOutPow(t) * maxRadius;
        uWireOpacity.value = Math.min(1, t / 0.06) * (1 - smoothstep(0.72, 1, t));
        if (t >= 1) {
          scanDone = true;
          uScanEnabled.value = 0.0;
          disposeCages();
          setScanStatus("Topology scan complete");
        }
      }

      // Data stream pulse motion
      flowClock += dt;
      for (const p of pulses) {
        const u = (flowClock * p.speed + p.offset) % 1;
        p.mesh.position.copy(p.curve.getPointAt(u));
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (prefersReduced.matches) {
        drawReducedStill();
        return;
      }
      if (!rafId && isVisible && !document.hidden) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible) ensureLoop();
        else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.05 }
    );
    io.observe(stage);

    const onVisibility = () => {
      if (!document.hidden && isVisible) ensureLoop();
      else if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onReducedChange = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ensureLoop();
    };
    prefersReduced.addEventListener("change", onReducedChange);

    if (prefersReduced.matches) {
      drawReducedStill();
    } else {
      startScan();
      ensureLoop();
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      prefersReduced.removeEventListener("change", onReducedChange);
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
  }, []);

  const topTeams = Object.entries(teamTotals)
    .filter(([k]) => k !== "unallocated")
    .length;

  return (
    <div ref={stageRef} className="hero-stage" role="img" aria-label="Wireframe diagram showing FOCUS billing streams routing across shared GPU nodes into team allocations and unattributed spend">
      <div className="hero-stage-grid" aria-hidden="true" />
      {webglUnavailable ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted">
          Interactive 3D view unavailable in this browser context. Telemetry tables remain live below.
        </div>
      ) : (
        <canvas ref={canvasRef} aria-hidden="true" />
      )}

      {/* Sparse diagnostic labels anchored to spatial planes */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-1">
        <span className="stage-chip">
          FOCUS billing &amp; AI events
        </span>
      </div>

      <div className="pointer-events-none absolute top-4 right-4 hidden sm:flex flex-col gap-1 items-end">
        <span className="stage-chip">
          Shared GPU <span className="mono-num text-accent">${gpuTotalUsd}</span>
        </span>
        <span className="stage-chip text-muted">
          gpu-node-01 / gpu-node-02
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap items-center gap-2">
        <span className="stage-chip">
          {topTeams} teams allocated
        </span>
        <span className="stage-chip stage-chip-sky">
          Unattributed <span className="mono-num">${unattributedUsd}</span>
        </span>
      </div>

      <button
        type="button"
        onClick={() => replayFnRef.current?.()}
        className="stage-replay-btn absolute bottom-4 right-4"
      >
        <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
        Replay scan
      </button>

      <span className="sr-only" aria-live="polite">
        {scanStatus}
      </span>
    </div>
  );
}
