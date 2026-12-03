"use client";

import { ContactShadows, Environment, Lightformer, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Component, type ReactNode, Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { KuroAvatar } from "./kuro-avatar";
import { drawKuroOnCanvas, KURO_MOODS, type KuroMoodKey } from "./kuro-moods";

export interface ReleaseInfo {
  version?: string;
  tag_name?: string;
  dmg_url?: string;
  dmg_size_bytes?: number;
}

interface PointerTilt {
  x: number;
  y: number;
  active: boolean;
}

class SceneErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Fallback cleanly without surfacing unhandled render errors
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function paintDisplayCanvas(canvas: HTMLCanvasElement, mood: KuroMoodKey) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const cfg = KURO_MOODS[mood];

  // Dark macOS wallpaper with radial mood aura
  ctx.fillStyle = cfg.wallpaperEdge;
  ctx.fillRect(0, 0, w, h);

  const aura = ctx.createRadialGradient(w * 0.5, h * 0.24, 30, w * 0.5, h * 0.36, w * 0.65);
  aura.addColorStop(0, cfg.wallpaperCenter);
  aura.addColorStop(1, "rgba(5, 6, 8, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient terminal card on desktop
  ctx.save();
  ctx.fillStyle = "rgba(10, 14, 20, 0.72)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(140, 210, 1000, 440, 22);
  ctx.fill();
  ctx.stroke();

  // Window traffic lights
  const dots = ["#EC6A5E", "#F4BF4F", "#61C554"];
  dots.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(178 + i * 24, 244, 7, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = "rgba(235, 242, 250, 0.45)";
  ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("zsh — drift session", 520, 250);

  // Terminal lines inside desktop window
  const lines = [
    { text: "$ pmset -g assertions | grep -i drift", color: "rgba(235,242,250,0.68)" },
    { text: `   state: ${cfg.captionTitle} · ${cfg.assertionState}`, color: cfg.rim },
    { text: `   detail: ${cfg.captionDetail}`, color: "rgba(235,242,250,0.52)" },
    { text: mood === "panic" ? "   [!] exit 1 — cargo test failed (banner stacked)" : "   [ok] job-scoped IOPMAssertion listener active", color: mood === "panic" ? "#FF8A95" : "rgba(235,242,250,0.45)" },
  ];
  lines.forEach((line, idx) => {
    ctx.fillStyle = line.color;
    ctx.font = "500 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(line.text, 182, 330 + idx * 56);
  });
  ctx.restore();

  // macOS top menu bar
  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.fillRect(0, 0, w, 48);
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.font = "600 19px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Drift", 42, 31);
  ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Rules", 112, 31);
  ctx.fillText("Hooks", 184, 31);
  ctx.textAlign = "right";
  ctx.fillText(mood === "sleepy" ? "02:14" : "02:28", w - 40, 31);
  ctx.textAlign = "left";

  // Hardware notch + expanded Drift notch pill
  const pillW = 480;
  const pillH = 92;
  const pillX = (w - pillW) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = 28;
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.roundRect(pillX, 0, pillW, pillH, [0, 0, 26, 26]);
  ctx.fill();
  ctx.restore();

  // Subtle rim border on notch pill
  ctx.strokeStyle = cfg.rim;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pillX + 1, -2, pillW - 2, pillH + 1, [0, 0, 26, 26]);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Authentic Kuro inside notch pill
  drawKuroOnCanvas(ctx, pillX + 54, 52, 56, mood);

  // Notch status label + live indicator dot
  ctx.fillStyle = "#F4F6FB";
  ctx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(cfg.label, pillX + 98, 46);

  ctx.fillStyle = "rgba(244, 246, 251, 0.68)";
  ctx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(cfg.notchText, pillX + 98, 72);

  ctx.fillStyle = cfg.rim;
  ctx.beginPath();
  ctx.arc(pillX + pillW - 30, 52, 7, 0, Math.PI * 2);
  ctx.fill();

  // Vertical stacked panic banner below primary pill (matches Phase A geometry)
  if (mood === "panic") {
    const cardW = 430;
    const cardH = 56;
    const cardX = (w - cardW) / 2;
    const cardY = pillH + 14;
    ctx.fillStyle = "rgba(18, 12, 16, 0.94)";
    ctx.strokeStyle = "rgba(255, 97, 112, 0.52)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#FF8A95";
    ctx.font = "600 17px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("cargo build · exit 1", cardX + 22, cardY + 34);

    ctx.fillStyle = "rgba(255, 97, 112, 0.22)";
    ctx.beginPath();
    ctx.roundRect(cardX + cardW - 104, cardY + 12, 84, 32, 10);
    ctx.fill();
    ctx.fillStyle = "#FFD1D6";
    ctx.font = "600 15px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("Dismiss", cardX + cardW - 88, cardY + 33);
  }
}

function LaptopModel({
  mood,
  pointer,
  reducedMotion,
}: {
  mood: KuroMoodKey;
  pointer: React.RefObject<PointerTilt>;
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current ?? document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 800;
    canvasRef.current = canvas;
    paintDisplayCanvas(canvas, mood);

    if (!textureRef.current) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      textureRef.current = tex;
    } else {
      textureRef.current.needsUpdate = true;
    }

    if (materialRef.current) {
      materialRef.current.map = textureRef.current;
      materialRef.current.emissiveMap = textureRef.current;
      materialRef.current.needsUpdate = true;
    }
  }, [mood]);

  useEffect(() => {
    return () => {
      textureRef.current?.dispose();
      textureRef.current = null;
    };
  }, []);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const p = pointer.current;
    const t = state.clock.elapsedTime;
    const floatY = reducedMotion ? 0 : Math.sin(t * 1.15) * 0.045;
    const idleYaw = reducedMotion ? -0.1 : -0.1 + Math.sin(t * 0.55) * 0.03;

    const targetRotX = p.active ? -0.14 - p.y * 0.17 : -0.14;
    const targetRotY = p.active ? -0.1 + p.x * 0.26 : idleYaw;
    const targetRotZ = p.active ? -p.x * 0.028 : 0;

    const speed = reducedMotion ? 20 : 6;
    group.rotation.x = THREE.MathUtils.damp(group.rotation.x, targetRotX, speed, delta);
    group.rotation.y = THREE.MathUtils.damp(group.rotation.y, targetRotY, speed, delta);
    group.rotation.z = THREE.MathUtils.damp(group.rotation.z, targetRotZ, speed, delta);
    group.position.y = THREE.MathUtils.damp(group.position.y, -0.18 + floatY, speed, delta);
  });

  const rimColor = KURO_MOODS[mood].rim;

  return (
    <group ref={groupRef} rotation={[-0.14, -0.1, 0]} position={[0, -0.18, 0]}>
      {/* Lid outer aluminum shell */}
      <RoundedBox args={[4.52, 2.86, 0.09]} radius={0.08} smoothness={4} position={[0, 0.14, -0.02]} castShadow>
        <meshStandardMaterial color="#181b20" metalness={0.82} roughness={0.26} />
      </RoundedBox>

      {/* Display glass bezel */}
      <RoundedBox args={[4.38, 2.72, 0.02]} radius={0.05} smoothness={4} position={[0, 0.14, 0.03]}>
        <meshStandardMaterial color="#050608" metalness={0.2} roughness={0.18} />
      </RoundedBox>

      {/* Active Retina display */}
      <mesh position={[0, 0.14, 0.043]}>
        <planeGeometry args={[4.22, 2.58]} />
        <meshStandardMaterial
          ref={materialRef}
          color="#0a0e14"
          emissive="#ffffff"
          emissiveIntensity={0.42}
          roughness={0.35}
          metalness={0.05}
        />
      </mesh>

      {/* Physical bezel camera lens at top lip */}
      <mesh position={[0, 1.41, 0.047]}>
        <boxGeometry args={[0.24, 0.042, 0.008]} />
        <meshStandardMaterial color="#010101" roughness={0.15} />
      </mesh>
      <mesh position={[0, 1.41, 0.052]}>
        <cylinderGeometry args={[0.013, 0.013, 0.004, 16]} />
        <meshStandardMaterial color="#1f2c38" emissive={rimColor} emissiveIntensity={0.45} />
      </mesh>

      {/* Mood light reflected onto aluminum keyboard deck */}
      <pointLight position={[0, 0.35, 1.35]} color={rimColor} intensity={1.15} distance={5.5} />

      {/* Hinge */}
      <mesh position={[0, -1.27, -0.04]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.048, 0.048, 3.25, 16]} />
        <meshStandardMaterial color="#111317" metalness={0.7} roughness={0.35} />
      </mesh>

      {/* Machined aluminum unibody base */}
      <RoundedBox
        args={[4.64, 0.12, 2.86]}
        radius={0.045}
        smoothness={4}
        position={[0, -1.35, 0.96]}
        rotation={[0.09, 0, 0]}
        castShadow
      >
        <meshStandardMaterial color="#8f959e" metalness={0.88} roughness={0.24} />
      </RoundedBox>

      {/* Keyboard well */}
      <mesh position={[0, -1.285, 0.65]} rotation={[0.09, 0, 0]}>
        <boxGeometry args={[3.76, 0.018, 1.24]} />
        <meshStandardMaterial color="#15181d" metalness={0.35} roughness={0.55} />
      </mesh>

      {/* Force Touch Trackpad */}
      <mesh position={[0, -1.352, 1.78]} rotation={[0.09, 0, 0]}>
        <boxGeometry args={[1.54, 0.014, 0.84]} />
        <meshStandardMaterial color="#7b818a" metalness={0.75} roughness={0.32} />
      </mesh>
    </group>
  );
}

function HardwareFallback({ mood }: { mood: KuroMoodKey }) {
  const cfg = KURO_MOODS[mood];
  return (
    <div className="mac-fallback" aria-label={`MacBook notch showing Kuro ${cfg.label}`}>
      <div className="mac-fallback-screen" style={{ background: `radial-gradient(circle at 50% 25%, ${cfg.wallpaperCenter}, ${cfg.wallpaperEdge})` }}>
        <div className="mac-fallback-notch" style={{ borderColor: `${cfg.rim}55` }}>
          <KuroAvatar mood={mood} size={28} />
          <div>
            <strong>{cfg.label}</strong>
            <span>{cfg.notchText}</span>
          </div>
          <i style={{ background: cfg.rim }} />
        </div>
        {mood === "panic" && (
          <div className="mac-fallback-banner">
            <span>cargo build · exit 1</span>
            <span>Dismiss</span>
          </div>
        )}
      </div>
      <div className="mac-fallback-base" />
    </div>
  );
}

const subscribeReducedMotion = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const getReducedMotionSnapshot = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const getReducedMotionServerSnapshot = () => false;

const subscribeNoop = () => () => {};
let cachedWebglSupport: boolean | null = null;
const getWebglSnapshot = () => {
  if (cachedWebglSupport !== null) return cachedWebglSupport;
  try {
    const testCanvas = document.createElement("canvas");
    const gl = testCanvas.getContext("webgl2") || testCanvas.getContext("webgl");
    cachedWebglSupport = Boolean(gl);
  } catch {
    cachedWebglSupport = false;
  }
  return cachedWebglSupport;
};
const getWebglServerSnapshot = () => true;

export default function DeviceScene({
  mood,
  pointer,
}: {
  mood: KuroMoodKey;
  pointer: React.RefObject<PointerTilt>;
}) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const webglSupported = useSyncExternalStore(
    subscribeNoop,
    getWebglSnapshot,
    getWebglServerSnapshot,
  );

  if (!webglSupported) {
    return <HardwareFallback mood={mood} />;
  }

  return (
    <SceneErrorBoundary fallback={<HardwareFallback mood={mood} />}>
      <Canvas
        camera={{ position: [0, 0.15, 7.6], fov: 35 }}
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={0.95} />
        <directionalLight position={[4, 5, 5]} intensity={2.1} castShadow />
        <directionalLight position={[-4, 2, 3]} intensity={0.8} color="#9bb8ff" />
        <Suspense fallback={null}>
          <LaptopModel mood={mood} pointer={pointer} reducedMotion={reducedMotion} />
          <Environment resolution={256}>
            <Lightformer form="rect" intensity={2.6} position={[0, 4, 3]} scale={[8, 3, 1]} color="#ffffff" />
            <Lightformer form="rect" intensity={1.4} position={[-5, 1, 2]} scale={[4, 4, 1]} color="#b4d2ff" />
            <Lightformer form="rect" intensity={1.2} position={[5, -1, 2]} scale={[4, 4, 1]} color="#4ee1b8" />
          </Environment>
          <ContactShadows position={[0, -2.55, 0]} opacity={0.38} scale={10} blur={2.4} />
        </Suspense>
      </Canvas>
    </SceneErrorBoundary>
  );
}
