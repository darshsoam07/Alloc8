import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RotateCcw } from "lucide-react";

type Props = {
  teamTotals: Record<string, string>;
  gpuTotalUsd: string;
  unattributedUsd: string;
};

const SCAN_DURATION = 2.9;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function easeOutPow(t: number): number {
  return 1 - Math.pow(1 - t, 1.35);
}

// Solid 3-face architectural maquette shader (no tone-mapping washout, crisp top/mid/shadow value separation)
const MAQUETTE_VERTEX = `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MAQUETTE_FRAGMENT = `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uShadowColor;
  uniform vec3 uScanOrigin;
  uniform float uScanRadius;
  uniform float uScanEnabled;
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 col;
    if (n.y > 0.55) {
      // Crisp top highlight face
      col = uTopColor;
    } else if (n.x < -0.35 || n.z < -0.35) {
      // Left-lit mid face (upper-left key light)
      col = uMidColor;
    } else {
      // Right / front shadow face for clear 3-value architectural separation
      col = uShadowColor;
    }

    // Subtle rim along far silhouette edges
    float rim = smoothstep(0.68, 1.0, 1.0 - abs(dot(n, vec3(0.0, 0.22, 0.97))));
    col = mix(col, uTopColor, rim * 0.08);

    // Highlight pulse as the scan wavefront sweeps across solid faces (never discards solid blocks)
    if (uScanEnabled > 0.5) {
      float d = distance(vWorldPos, uScanOrigin);
      float band = exp(-pow((d - uScanRadius) / 0.42, 2.0));
      col = mix(col, vec3(0.02, 0.588, 0.412), band * 0.38);
    }

    gl_FragColor = vec4(col, 1.0);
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
    float rim = exp(-pow((dist - uScanRadius) / 0.55, 2.0));
    float trail = smoothstep(uScanRadius, uScanRadius - 3.6, dist);
    float alpha = (rim * 1.0 + trail * 0.36) * uWireOpacity;
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 1.0));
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
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    // Transparent canvas lets the crisp #FCFBF9 + 24px #E7E5DE blueprint grid show cleanly underneath
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(0, 1.45, 10.6);

    const root = new THREE.Group();
    root.position.set(-0.22, 0.14, 0);
    root.rotation.set(0.36, -0.46, 0.015);
    scene.add(root);

    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();
    root.add(farGroup);
    root.add(nearGroup);

    const scanOrigin = new THREE.Vector3(-4.8, -2.6, -2.2);
    const uScanRadius = { value: 0 };
    const uScanEnabled = { value: 1.0 };
    const uWireOpacity = { value: 1.0 };

    const disposables: Array<{ dispose: () => void }> = [];
    const cageMeshes: THREE.LineSegments[] = [];

    // Exact requested 3-face architectural material palettes
    const PALETTES = {
      plate: { top: 0xfaf8f3, mid: 0xe2dfd5, shadow: 0xcfcbc0, edge: 0x52525b, edgeOp: 0.68 },
      emerald: { top: 0x34d399, mid: 0x10b981, shadow: 0x059669, edge: 0x065f46, edgeOp: 0.85 },
      amber: { top: 0xfbbf24, mid: 0xf59e0b, shadow: 0xd97706, edge: 0x92400e, edgeOp: 0.85 },
      carbon: { top: 0x3f3f46, mid: 0x27272a, shadow: 0x18181b, edge: 0x18181b, edgeOp: 0.9 },
    } as const;

    const makeSolidMat = (pal: { top: number; mid: number; shadow: number }) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: MAQUETTE_VERTEX,
        fragmentShader: MAQUETTE_FRAGMENT,
        uniforms: {
          uTopColor: { value: new THREE.Color(pal.top) },
          uMidColor: { value: new THREE.Color(pal.mid) },
          uShadowColor: { value: new THREE.Color(pal.shadow) },
          uScanOrigin: { value: scanOrigin },
          uScanRadius,
          uScanEnabled,
        },
        transparent: false,
        depthWrite: true,
      });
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
      });
      disposables.push(m);
      return m;
    };

    const addEdgeLines = (
      geom: THREE.BufferGeometry,
      parent: THREE.Object3D,
      pos: THREE.Vector3,
      hex: number,
      opacity: number
    ) => {
      const edges = new THREE.EdgesGeometry(geom);
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity });
      const lines = new THREE.LineSegments(edges, mat);
      lines.position.copy(pos);
      parent.add(lines);
      disposables.push(edges, mat);
    };

    const buildCage = (
      geom: THREE.BufferGeometry,
      color: number,
      parent: THREE.Object3D,
      pos: THREE.Vector3
    ) => {
      const edges = new THREE.EdgesGeometry(geom);
      const wire = new THREE.LineSegments(edges, makeCageMat(color));
      wire.position.copy(pos);
      parent.add(wire);
      cageMeshes.push(wire);
      disposables.push(edges);
      return wire;
    };

    // Soft grounded contact shadow plane helper
    const addContactShadow = (
      w: number,
      d: number,
      parent: THREE.Object3D,
      x: number,
      y: number,
      z: number,
      opacity = 0.14
    ) => {
      const g = new THREE.PlaneGeometry(w, d);
      const m = new THREE.MeshBasicMaterial({
        color: 0x18181b,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      parent.add(mesh);
      disposables.push(g, m);
    };

    // ------------------------------------------------------------
    // Tier 0 (Top): FOCUS Billing Streams & AI Request Events
    // ------------------------------------------------------------
    const layerTopGeom = new THREE.BoxGeometry(5.2, 0.18, 3.0);
    const layerTopPos = new THREE.Vector3(0, 1.55, -0.35);
    disposables.push(layerTopGeom);
    const layerTop = new THREE.Mesh(layerTopGeom, makeSolidMat(PALETTES.plate));
    layerTop.position.copy(layerTopPos);
    farGroup.add(layerTop);
    addEdgeLines(layerTopGeom, farGroup, layerTopPos, PALETTES.plate.edge, PALETTES.plate.edgeOp);
    buildCage(layerTopGeom, 0x059669, farGroup, layerTopPos);

    const sourceSpecs = [
      { x: -1.75, w: 0.78, h: 0.22, pal: PALETTES.carbon },
      { x: -0.58, w: 0.98, h: 0.24, pal: PALETTES.emerald },
      { x: 0.65, w: 0.86, h: 0.22, pal: PALETTES.amber },
      { x: 1.78, w: 0.72, h: 0.22, pal: PALETTES.amber },
    ];
    sourceSpecs.forEach((spec) => {
      const g = new THREE.BoxGeometry(spec.w, spec.h, 0.56);
      const p = new THREE.Vector3(spec.x, 1.64 + spec.h / 2, -0.35);
      disposables.push(g);
      const mesh = new THREE.Mesh(g, makeSolidMat(spec.pal));
      mesh.position.copy(p);
      farGroup.add(mesh);
      addEdgeLines(g, farGroup, p, spec.pal.edge, spec.pal.edgeOp);
      addContactShadow(spec.w + 0.12, 0.68, farGroup, spec.x + 0.04, 1.645, -0.31, 0.12);
    });

    // ------------------------------------------------------------
    // Tier 1 (Mid): Shared GPU Cluster (gpu-node-01 healthy emerald, gpu-node-02 idle amber)
    // ------------------------------------------------------------
    const gpuPlaneGeom = new THREE.BoxGeometry(4.5, 0.18, 2.55);
    const gpuPlanePos = new THREE.Vector3(0, 0.05, 0);
    disposables.push(gpuPlaneGeom);
    const gpuPlane = new THREE.Mesh(gpuPlaneGeom, makeSolidMat(PALETTES.plate));
    gpuPlane.position.copy(gpuPlanePos);
    nearGroup.add(gpuPlane);
    addEdgeLines(gpuPlaneGeom, nearGroup, gpuPlanePos, PALETTES.plate.edge, PALETTES.plate.edgeOp);
    buildCage(gpuPlaneGeom, 0x059669, nearGroup, gpuPlanePos);

    const nodeSpecs = [
      { x: -1.05, w: 1.48, h: 0.48, d: 1.4, pal: PALETTES.emerald }, // gpu-node-01
      { x: 1.05, w: 1.48, h: 0.24, d: 1.4, pal: PALETTES.amber },    // gpu-node-02 (idle warning)
    ];
    nodeSpecs.forEach((n) => {
      const ng = new THREE.BoxGeometry(n.w, n.h, n.d);
      const np = new THREE.Vector3(n.x, 0.14 + n.h / 2, 0);
      disposables.push(ng);
      const nodeMesh = new THREE.Mesh(ng, makeSolidMat(n.pal));
      nodeMesh.position.copy(np);
      nearGroup.add(nodeMesh);
      addEdgeLines(ng, nearGroup, np, n.pal.edge, n.pal.edgeOp);
      buildCage(ng, n.pal.edge, nearGroup, np);
      addContactShadow(n.w + 0.18, n.d + 0.18, nearGroup, n.x + 0.07, 0.145, 0.07, 0.16);
    });

    // ------------------------------------------------------------
    // Tier 2 (Bottom): Team Allocation Ledger (solid emerald + amber unallocated)
    // ------------------------------------------------------------
    const ledgerGeom = new THREE.BoxGeometry(5.55, 0.2, 3.25);
    const ledgerPos = new THREE.Vector3(0, -1.5, 0.35);
    disposables.push(ledgerGeom);
    const ledgerPlane = new THREE.Mesh(ledgerGeom, makeSolidMat(PALETTES.plate));
    ledgerPlane.position.copy(ledgerPos);
    nearGroup.add(ledgerPlane);
    addEdgeLines(ledgerGeom, nearGroup, ledgerPos, PALETTES.plate.edge, PALETTES.plate.edgeOp);
    buildCage(ledgerGeom, 0x059669, nearGroup, ledgerPos);
    // Soft grounded shadow directly beneath bottom architectural slab
    addContactShadow(5.9, 3.55, nearGroup, 0.14, -1.78, 0.48, 0.1);

    const bucketSpecs = [
      { x: -1.85, w: 1.04, h: 0.56, pal: PALETTES.emerald }, // support-ai
      { x: -0.62, w: 0.96, h: 0.44, pal: PALETTES.emerald }, // search
      { x: 0.58, w: 0.88, h: 0.3, pal: PALETTES.emerald },   // platform
      { x: 1.82, w: 0.88, h: 0.28, pal: PALETTES.amber },    // unallocated (unattributed_spend)
    ];
    bucketSpecs.forEach((b) => {
      const bg = new THREE.BoxGeometry(b.w, b.h, 1.35);
      const bp = new THREE.Vector3(b.x, -1.4 + b.h / 2, 0.35);
      disposables.push(bg);
      const bMesh = new THREE.Mesh(bg, makeSolidMat(b.pal));
      bMesh.position.copy(bp);
      nearGroup.add(bMesh);
      addEdgeLines(bg, nearGroup, bp, b.pal.edge, b.pal.edgeOp);
      addContactShadow(b.w + 0.16, 1.5, nearGroup, b.x + 0.06, -1.395, 0.42, 0.15);
    });

    // ------------------------------------------------------------
    // High-visibility vertical routing conduits (TubeGeometry so width > 1px on Windows WebGL)
    // ------------------------------------------------------------
    const conduitMatCarbon = new THREE.MeshBasicMaterial({ color: 0x18181b, transparent: true, opacity: 0.88 });
    const conduitMatEmerald = new THREE.MeshBasicMaterial({ color: 0x059669, transparent: true, opacity: 0.94 });
    const conduitMatAmber = new THREE.MeshBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.94 });
    disposables.push(conduitMatCarbon, conduitMatEmerald, conduitMatAmber);

    const anchorGeom = new THREE.SphereGeometry(0.062, 10, 10);
    const pulseGeom = new THREE.SphereGeometry(0.088, 12, 12);
    const pulseMatEmerald = new THREE.MeshBasicMaterial({ color: 0x059669 });
    const pulseMatAmber = new THREE.MeshBasicMaterial({ color: 0xd97706 });
    const pulseMatCarbon = new THREE.MeshBasicMaterial({ color: 0x18181b });
    disposables.push(anchorGeom, pulseGeom, pulseMatEmerald, pulseMatAmber, pulseMatCarbon);

    const flowRoutes: Array<{ pts: THREE.Vector3[]; mat: THREE.MeshBasicMaterial; pulseMat: THREE.MeshBasicMaterial }> = [
      { pts: [new THREE.Vector3(-1.75, 1.46, -0.35), new THREE.Vector3(-1.75, 0.92, -0.2), new THREE.Vector3(-1.05, 0.62, 0)], mat: conduitMatCarbon, pulseMat: pulseMatCarbon },
      { pts: [new THREE.Vector3(-0.58, 1.46, -0.35), new THREE.Vector3(-0.72, 0.96, -0.18), new THREE.Vector3(-1.05, 0.62, 0)], mat: conduitMatEmerald, pulseMat: pulseMatEmerald },
      { pts: [new THREE.Vector3(0.65, 1.46, -0.35), new THREE.Vector3(0.82, 0.95, -0.15), new THREE.Vector3(1.05, 0.38, 0)], mat: conduitMatAmber, pulseMat: pulseMatAmber },
      { pts: [new THREE.Vector3(-1.05, -0.04, 0), new THREE.Vector3(-1.5, -0.45, 0.16), new THREE.Vector3(-1.85, -0.84, 0.35)], mat: conduitMatEmerald, pulseMat: pulseMatEmerald },
      { pts: [new THREE.Vector3(-1.05, -0.04, 0), new THREE.Vector3(-0.84, -0.48, 0.18), new THREE.Vector3(-0.62, -0.96, 0.35)], mat: conduitMatEmerald, pulseMat: pulseMatEmerald },
      { pts: [new THREE.Vector3(1.05, -0.04, 0), new THREE.Vector3(0.82, -0.52, 0.18), new THREE.Vector3(0.58, -1.1, 0.35)], mat: conduitMatCarbon, pulseMat: pulseMatEmerald },
      { pts: [new THREE.Vector3(1.78, 1.46, -0.35), new THREE.Vector3(1.82, 0.25, 0.08), new THREE.Vector3(1.82, -1.12, 0.35)], mat: conduitMatAmber, pulseMat: pulseMatAmber },
    ];

    const curves = flowRoutes.map((route) => {
      const curve = new THREE.CatmullRomCurve3(route.pts);
      const tubeGeom = new THREE.TubeGeometry(curve, 18, 0.02, 6, false);
      disposables.push(tubeGeom);
      nearGroup.add(new THREE.Mesh(tubeGeom, route.mat));

      // Anchor node dots at start and end junctions
      const startDot = new THREE.Mesh(anchorGeom, route.mat);
      startDot.position.copy(route.pts[0]);
      const endDot = new THREE.Mesh(anchorGeom, route.mat);
      endDot.position.copy(route.pts[route.pts.length - 1]);
      nearGroup.add(startDot, endDot);

      return { curve, pulseMat: route.pulseMat };
    });

    const pulses = curves.map(({ curve, pulseMat }, idx) => {
      const mesh = new THREE.Mesh(pulseGeom, pulseMat);
      nearGroup.add(mesh);
      return { mesh, curve, offset: idx * 0.17, speed: 0.3 + (idx % 3) * 0.06 };
    });

    // Crisp horizontal scan sweep beam crossing all 3 tiers during Replay scan
    const beamGeom = new THREE.PlaneGeometry(6.6, 4.2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamEdgesGeom = new THREE.EdgesGeometry(beamGeom);
    const beamEdgesMat = new THREE.LineBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.9,
    });
    const scanBeam = new THREE.Group();
    const beamFill = new THREE.Mesh(beamGeom, beamMat);
    const beamFrame = new THREE.LineSegments(beamEdgesGeom, beamEdgesMat);
    scanBeam.add(beamFill, beamFrame);
    scanBeam.rotation.x = -Math.PI / 2;
    scanBeam.visible = false;
    root.add(scanBeam);
    disposables.push(beamGeom, beamMat, beamEdgesGeom, beamEdgesMat);

    let maxRadius = 11.8;

    const recomputeReach = () => {
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(nearGroup);
      const topBox = new THREE.Box3().setFromObject(farGroup);
      box.union(topBox);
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
      maxRadius = Math.max(...corners.map((c) => c.distanceTo(scanOrigin))) + 2.2;
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      renderer.setSize(rect.width, rect.height, false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      camera.aspect = rect.width / rect.height;
      camera.position.z = rect.width < 520 ? 13.0 : 10.6;
      camera.updateProjectionMatrix();
      recomputeReach();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();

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
      const cy = 1.45 + sy * 0.42;
      camera.position.x = cx;
      camera.position.y = cy;
      camera.lookAt(cx * 0.42, (cy - 1.45) * 0.42, 0);
      nearGroup.rotation.y = sx * 0.055;
      nearGroup.rotation.x = sy * 0.026;
      farGroup.rotation.y = sx * 0.03;
    };

    const disposeCages = () => {
      for (const cage of cageMeshes) {
        cage.parent?.remove(cage);
      }
      cageMeshes.length = 0;
      scanBeam.visible = false;
    };

    const drawReducedStill = () => {
      uScanEnabled.value = 0.0;
      scanBeam.visible = false;
      disposeCages();
      applyOrbit(0.24, -0.1);
      pulses.forEach(({ mesh, curve, offset }) => {
        mesh.position.copy(curve.getPointAt(offset % 1));
      });
      renderer.render(scene, camera);
      setScanStatus("Static architectural view (reduced motion)");
    };

    const startScan = () => {
      if (prefersReduced.matches) {
        drawReducedStill();
        return;
      }
      if (cageMeshes.length === 0) {
        buildCage(layerTopGeom, 0x059669, farGroup, layerTopPos);
        buildCage(gpuPlaneGeom, 0x059669, nearGroup, gpuPlanePos);
        nodeSpecs.forEach((n) => {
          const ng = new THREE.BoxGeometry(n.w, n.h, n.d);
          disposables.push(ng);
          buildCage(ng, n.pal.edge, nearGroup, new THREE.Vector3(n.x, 0.14 + n.h / 2, 0));
        });
        buildCage(ledgerGeom, 0x059669, nearGroup, ledgerPos);
      }
      scanElapsed = 0;
      scanDone = false;
      uScanEnabled.value = 1.0;
      uWireOpacity.value = 0.0;
      uScanRadius.value = 0.0;
      scanBeam.visible = true;
      scanBeam.position.y = -1.75;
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

      const alpha = 1 - Math.pow(1 - 0.055, dt * 60);
      smooth.x += (target.x - smooth.x) * alpha;
      smooth.y += (target.y - smooth.y) * alpha;
      applyOrbit(smooth.x, smooth.y);

      root.rotation.y = -0.46 + Math.sin(now * 0.00028) * 0.04;

      if (!scanDone) {
        scanElapsed += dt;
        const t = Math.min(1, scanElapsed / SCAN_DURATION);
        uScanRadius.value = easeOutPow(t) * maxRadius;
        uWireOpacity.value = Math.min(1, t / 0.06) * (1 - smoothstep(0.75, 1, t));

        // Sweep crisp horizontal emerald scan beam cleanly from bottom tier to top tier
        scanBeam.position.y = -1.75 + t * 3.85;
        const beamFade = Math.min(1, t / 0.08) * (1 - smoothstep(0.84, 1, t));
        beamMat.opacity = 0.14 * beamFade;
        beamEdgesMat.opacity = 0.92 * beamFade;

        if (t >= 1) {
          scanDone = true;
          uScanEnabled.value = 0.0;
          disposeCages();
          setScanStatus("Topology scan complete");
        }
      }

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

  const topTeams = Object.entries(teamTotals).filter(([k]) => k !== "unallocated").length;

  return (
    <div className="tech-frame">
      <span className="corner-bracket hero-bracket tl" aria-hidden="true" />
      <span className="corner-bracket hero-bracket tr" aria-hidden="true" />
      <span className="corner-bracket hero-bracket bl" aria-hidden="true" />
      <span className="corner-bracket hero-bracket br" aria-hidden="true" />
      <div
        ref={stageRef}
        className="hero-stage"
        role="img"
        aria-label="Architectural maquette diagram showing FOCUS billing streams routing across shared GPU nodes into team allocations and unattributed spend"
      >
        <div className="hero-stage-grid" aria-hidden="true" />
        {webglUnavailable ? (
          <div className="absolute inset-0 z-[1] flex items-center justify-center p-6 text-center text-sm text-muted">
            Interactive 3D view unavailable in this browser context. Telemetry tables remain live below.
          </div>
        ) : (
          <canvas ref={canvasRef} className="relative z-[1]" aria-hidden="true" />
        )}

        <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-1">
          <span className="stage-chip">FOCUS billing &amp; AI events</span>
        </div>

        <div className="pointer-events-none absolute top-4 right-4 z-10 hidden sm:flex flex-col gap-1 items-end">
          <span className="stage-chip">
            Shared GPU <span className="mono-num text-accent-ink">${gpuTotalUsd}</span>
          </span>
          <span className="stage-chip text-muted-mono">gpu-node-01 / gpu-node-02</span>
        </div>

        <div className="pointer-events-none absolute bottom-4 left-4 z-10 flex flex-wrap items-center gap-2">
          <span className="stage-chip">{topTeams} teams allocated</span>
          <span className="stage-chip stage-chip-warn">
            Unattributed <span className="mono-num">${unattributedUsd}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => replayFnRef.current?.()}
          className="stage-replay-btn absolute bottom-4 right-4 z-10"
        >
          <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
          Replay scan
        </button>

        <span className="sr-only" aria-live="polite">
          {scanStatus}
        </span>
      </div>
    </div>
  );
}
