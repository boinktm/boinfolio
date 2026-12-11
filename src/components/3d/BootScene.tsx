import { Component, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Grid, Line, Sparkles } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { AdditiveBlending, Group, MathUtils } from 'three';

interface SceneProps { animate: boolean; bloom: boolean; }

/** Shared between the DOM drag handlers and the render loop. */
interface Spin { yaw: number; pitch: number; vYaw: number; vPitch: number; dragging: boolean; wake: () => void; }

const CORE: [number, number, number] = [1.4, 1.5, 0];
const PURPLES = ['#5b2bb8', '#3a1f7a', '#7a3cff', '#2a1f6b', '#8f4dff', '#1b2a7a'];
const IDLE_SPIN = .09;          // radians per second while nobody is dragging
const PITCH_LIMIT = .75;

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Orbiting low-poly shards that tumble around the core. */
function OrbitShards({ animate }: { animate: boolean }) {
  const shards = useMemo(() => {
    const rand = seeded(7);
    return Array.from({ length: 18 }, (_, i) => {
      const angle = (i / 18) * Math.PI * 2 + rand() * .3;
      const radius = 3.4 + rand() * 2.4;
      return {
        position: [Math.cos(angle) * radius, (rand() - .5) * 2.6, Math.sin(angle) * radius] as [number, number, number],
        rotation: [rand() * 6, rand() * 6, rand() * 6] as [number, number, number],
        scale: [.25 + rand() * .35, .45 + rand() * .7, .25 + rand() * .3] as [number, number, number],
        color: PURPLES[i % PURPLES.length], spin: .2 + rand() * .6, kind: i % 3,
      };
    });
  }, []);
  const refs = useRef<(Group | null)[]>([]);
  useFrame((_, delta) => {
    if (!animate) return;
    const step = Math.min(delta, .05);
    refs.current.forEach((shard, i) => { const s = shards[i]; if (shard && s) { shard.rotation.x += step * s.spin; shard.rotation.y += step * s.spin * .7; } });
  });
  return <>{shards.map((shard, i) => <group key={i} ref={node => { refs.current[i] = node; }} position={shard.position} rotation={shard.rotation} scale={shard.scale}>
    <mesh>
      {shard.kind === 0 ? <octahedronGeometry args={[1, 0]} /> : shard.kind === 1 ? <tetrahedronGeometry args={[1.1, 0]} /> : <icosahedronGeometry args={[.9, 0]} />}
      <meshStandardMaterial color={shard.color} flatShading metalness={.5} roughness={.35} emissive={shard.color} emissiveIntensity={.35} />
      <Edges color="#8fe3ff" transparent opacity={.45} />
    </mesh>
  </group>)}</>;
}

/** Four esoteric sigils as neon line-art, orbiting on a tilted ring: eye, vesica piscis, seed of life, ouroboros spiral. */
type P3 = [number, number, number];
const arc = (cx: number, cy: number, r: number, from = 0, to = Math.PI * 2, n = 40): P3[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]; });
function SigilGlyphs({ animate }: { animate: boolean }) {
  const glyphs = useMemo(() => {
    const lid = (sign: number): P3[] => Array.from({ length: 33 }, (_, i) => { const t = -1 + 2 * i / 32; return [t * .5, sign * .3 * (1 - t * t), 0]; });
    const r = .17;
    const spiral: P3[] = Array.from({ length: 81 }, (_, i) => { const a = i / 80 * Math.PI * 3.6; const rr = .08 + i / 80 * .36; return [Math.cos(a) * rr, Math.sin(a) * rr, 0]; });
    return [
      { color: '#3fe0d0', lines: [lid(1), lid(-1), arc(0, 0, .14), arc(0, 0, .04, 0, Math.PI * 2, 12)] },
      { color: '#c86bff', lines: [arc(-.14, 0, .3), arc(.14, 0, .3), [[0, -.42, 0], [0, .42, 0]] as P3[]] },
      { color: '#4fb8ff', lines: [arc(0, 0, r), ...Array.from({ length: 6 }, (_, k) => arc(Math.cos(k * Math.PI / 3) * r, Math.sin(k * Math.PI / 3) * r, r)), arc(0, 0, r * 2.05, 0, Math.PI * 2, 56)] },
      { color: '#ff7ad9', lines: [spiral, arc(0, 0, .46, .3, Math.PI * 2 - .1, 48), [[.43, .16, 0], [.46, .02, 0], [.33, .08, 0]] as P3[]] },
    ] as { color: string; lines: P3[][] }[];
  }, []);
  const ring = useRef<Group>(null);
  const faces = useRef<(Group | null)[]>([]);
  useFrame((_, delta) => {
    if (!animate || !ring.current) return;
    const step = Math.min(delta, .05);
    ring.current.rotation.y -= step * .25;
    faces.current.forEach((face, i) => { if (face) face.rotation.y += step * (.6 + i * .1); });
  });
  const ringPoints = useMemo(() => Array.from({ length: 97 }, (_, i) => { const a = (i / 96) * Math.PI * 2; return [Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6] as [number, number, number]; }), []);
  return <group rotation={[.35, 0, -.18]}>
    <Line points={ringPoints} color="#3fe0d0" lineWidth={1.2} transparent opacity={.55} toneMapped={false} />
    <group ref={ring}>
      {glyphs.map((glyph, i) => { const a = (i / 4) * Math.PI * 2; return <group key={i} ref={node => { faces.current[i] = node; }} position={[Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6]}>
        {glyph.lines.map((points, k) => <Line key={k} points={points} color={glyph.color} lineWidth={2.6} toneMapped={false} />)}
      </group>; })}
    </group>
  </group>;
}

/** The faceted crystal at the centre: flat-shaded shell, glowing heart, two cage rings. */
function Core({ animate }: { animate: boolean }) {
  const heart = useRef<Group>(null);
  const t = useRef(0);
  useFrame((_, delta) => {
    if (!animate || !heart.current) return;
    t.current += Math.min(delta, .05);
    heart.current.rotation.y -= Math.min(delta, .05) * .6;
    heart.current.scale.setScalar(1 + Math.sin(t.current * 1.6) * .06);
  });
  return <group>
    <mesh scale={[1.25, 1.7, 1.25]}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#6a35d8" flatShading metalness={.6} roughness={.25} emissive="#2c1170" emissiveIntensity={.6} transparent opacity={.82} />
      <Edges color="#dff6ff" transparent opacity={.75} />
    </mesh>
    <group ref={heart}>
      <mesh scale={[.55, .8, .55]}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#c9a2ff" transparent opacity={.9} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.75, .025, 4, 6]} /><meshBasicMaterial color="#3fe0d0" toneMapped={false} /></mesh>
    <mesh rotation={[Math.PI / 2.6, .5, 0]}><torusGeometry args={[2.0, .018, 4, 8]} /><meshBasicMaterial color="#c86bff" toneMapped={false} /></mesh>
  </group>;
}

/** Far, slow, oversized shards that give the backdrop depth. */
function BackdropShards({ animate }: { animate: boolean }) {
  const group = useRef<Group>(null);
  const shards = useMemo(() => {
    const rand = seeded(31);
    return Array.from({ length: 14 }, (_, i) => ({
      position: [(rand() - .5) * 46, rand() * 16 - 3, -16 - rand() * 14] as [number, number, number],
      rotation: [rand() * 6, rand() * 6, rand() * 6] as [number, number, number],
      scale: 1.4 + rand() * 2.8, color: PURPLES[i % PURPLES.length],
    }));
  }, []);
  useFrame((_, delta) => { if (animate && group.current) group.current.rotation.y += Math.min(delta, .05) * .006; });
  return <group ref={group}>{shards.map((shard, i) => <mesh key={i} position={shard.position} rotation={shard.rotation} scale={shard.scale}>
    <tetrahedronGeometry args={[1, 0]} />
    <meshStandardMaterial color={shard.color} flatShading metalness={.3} roughness={.6} emissive={shard.color} emissiveIntensity={.25} transparent opacity={.55} />
  </mesh>)}</group>;
}

function World({ animate, bloom, spin }: SceneProps & { spin: Spin }) {
  const pivot = useRef<Group>(null);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { spin.wake = invalidate; }, [spin, invalidate]);
  useFrame((_, delta) => {
    const step = Math.min(delta, .05);
    if (!spin.dragging) {
      // Fling inertia, easing back toward a slow idle spin and a level horizon.
      const idle = animate ? IDLE_SPIN : 0;
      spin.vYaw = MathUtils.damp(spin.vYaw, idle, 1.6, step);
      spin.vPitch = MathUtils.damp(spin.vPitch, 0, 3, step);
      spin.yaw += spin.vYaw * step;
      spin.pitch = MathUtils.clamp(spin.pitch + spin.vPitch * step, -PITCH_LIMIT, PITCH_LIMIT);
      if (!animate) spin.pitch = MathUtils.damp(spin.pitch, 0, .8, step);
    }
    if (pivot.current) {
      pivot.current.rotation.y = MathUtils.damp(pivot.current.rotation.y, spin.yaw, 12, step);
      pivot.current.rotation.x = MathUtils.damp(pivot.current.rotation.x, spin.pitch, 12, step);
      // With the render loop on demand (reduced motion), keep drawing until the motion settles.
      const moving = Math.abs(spin.vYaw) > .002 || Math.abs(pivot.current.rotation.y - spin.yaw) > .001 || Math.abs(pivot.current.rotation.x - spin.pitch) > .001;
      if (!animate && (moving || spin.dragging)) invalidate();
    }
  });
  return <>
    <fogExp2 attach="fog" args={['#0a0c35', .034]} />
    <ambientLight intensity={.55} color="#6a5cff" />
    <directionalLight position={[-5, 8, 6]} intensity={2.4} color="#bfe9ff" />
    <pointLight position={[5, 2, 4]} intensity={30} color="#c86bff" />
    <pointLight position={[-3, -1, 3]} intensity={18} color="#3fe0d0" />
    <group position={CORE}><group ref={pivot}>
      <Core animate={animate} /><OrbitShards animate={animate} /><SigilGlyphs animate={animate} />
    </group></group>
    <BackdropShards animate={animate} />
    <Grid position={[0, -1.6, 0]} infiniteGrid cellSize={1} cellThickness={.6} cellColor="#3a2a8a" sectionSize={4} sectionThickness={1.2}
      sectionColor="#3fe0d0" fadeDistance={34} fadeStrength={2.2} />
    {animate && <Sparkles count={50} scale={[24, 10, 18]} position={[0, 2, -4]} size={1.6} speed={.15} opacity={.4} color="#c9b8ff" />}
    {bloom && <EffectComposer multisampling={0}><Bloom intensity={.8} luminanceThreshold={.6} mipmapBlur /></EffectComposer>}
  </>;
}

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function BootScene({ animate, bloom }: SceneProps) {
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [dragging, setDragging] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const spin = useRef<Spin>({ yaw: -.4, pitch: 0, vYaw: IDLE_SPIN, vPitch: 0, dragging: false, wake: () => {} }).current;
  const last = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    if (failed) return;
    const element = canvas.current;
    const lost = (event: Event) => { event.preventDefault(); setFailed(true); };
    element?.addEventListener('webglcontextlost', lost);
    return () => element?.removeEventListener('webglcontextlost', lost);
  }, [failed, retry]);

  // The scene sits beneath every window, icon and the taskbar, so it only ever
  // receives pointer events from empty desktop space.
  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    last.current = { x: event.clientX, y: event.clientY, t: event.timeStamp };
    spin.dragging = true; spin.vYaw = 0; spin.vPitch = 0; setDragging(true); spin.wake();
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const prev = last.current;
    if (!spin.dragging || !prev) return;
    const dx = event.clientX - prev.x, dy = event.clientY - prev.y;
    const dt = Math.max((event.timeStamp - prev.t) / 1000, 1 / 240);
    const yaw = dx * .0065, pitch = dy * .0045;
    spin.yaw += yaw;
    spin.pitch = MathUtils.clamp(spin.pitch + pitch, -PITCH_LIMIT, PITCH_LIMIT);
    spin.vYaw = MathUtils.clamp(MathUtils.lerp(spin.vYaw, yaw / dt, .5), -9, 9);
    spin.vPitch = MathUtils.clamp(MathUtils.lerp(spin.vPitch, pitch / dt, .5), -5, 5);
    last.current = { x: event.clientX, y: event.clientY, t: event.timeStamp };
    spin.wake();
  }
  function up(event: ReactPointerEvent<HTMLDivElement>) {
    if (!spin.dragging) return;
    // A pause before release means no fling.
    if (last.current && event.timeStamp - last.current.t > 90) { spin.vYaw = 0; spin.vPitch = 0; }
    spin.dragging = false; last.current = null; setDragging(false); spin.wake();
  }

  return <div className={`scene spin-scene${dragging ? ' dragging' : ''}`} role="img"
    aria-label="A faceted purple crystal core ringed by tumbling low-poly shards and neon esoteric sigils, floating over a glowing HUD grid. Drag empty desktop space to spin it."
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
    {!failed && <SceneBoundary key={retry} onError={() => setFailed(true)}>
      <Canvas ref={canvas} dpr={[1, 1.5]} frameloop={animate ? 'always' : 'demand'} camera={{ position: [0, 2.6, 12], fov: 46, near: .1, far: 80 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }} fallback={<span>WebGL is unavailable. Static environment active.</span>}
        onCreated={({ camera }) => camera.lookAt(.6, 1.2, 0)}>
        <World animate={animate} bloom={bloom} spin={spin} />
      </Canvas>
    </SceneBoundary>}
    {failed && <div className="scene-error">3D rendering paused. <button onClick={() => { setRetry(v => v + 1); setFailed(false); }}>Retry graphics</button></div>}
  </div>;
}
