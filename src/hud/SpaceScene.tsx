import { useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/* Full-screen nebula: deep space, sinuous blue/violet light ribbons, stars and dust. */
const skyVertex = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`;
const skyFragment = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= .5; } return v; }
float starLayer(vec2 p, float scale, float threshold, float gain) {
  vec2 cell = floor(p * scale), local = fract(p * scale);
  float h = hash(cell);
  if (h < threshold) return 0.0;
  vec2 centre = vec2(hash(cell + 1.7), hash(cell + 9.2)) * .6 + .2;
  float d = length(local - centre);
  float twinkle = .6 + .4 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(.12, 0.0, d) * twinkle * gain;
}
// A glowing ribbon whose centre line snakes diagonally across the frame.
vec3 ribbon(vec2 p, float offset, float width, float phase, vec3 core, vec3 rim) {
  float t = uTime * .045;
  float centre = offset + (1.0 - p.y) * .26 + .13 * sin(p.y * 3.4 + phase + t * 2.0) + .04 * sin(p.y * 7.3 - phase * 1.7 + t * 3.0);
  float warp = (fbm(vec2(p.y * 3.0 + phase, t)) - .5) * .12;
  float d = p.x - centre - warp;
  float w = width * (.65 + .7 * fbm(vec2(p.y * 2.2 - t, phase)));
  float glow = exp(-d * d / (w * w));
  float halo = exp(-d * d / (w * w * 14.0));
  // fine filaments that streak along the ribbon
  float strands = pow(fbm(vec2(d * 38.0, p.y * 2.5 + t * 1.5 + phase)), 2.2) * 1.6;
  return core * glow * (.35 + strands) + rim * halo * .55;
}
void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec3 col = mix(vec3(.004, .008, .028), vec3(.012, .02, .06), uv.y);
  // background haze
  float haze = fbm(p * 1.4 + vec2(uTime * .006, 0.0));
  col += vec3(.03, .04, .12) * haze * smoothstep(.0, .9, uv.x);
  col += vec3(.05, .07, .16) * pow(fbm(p * 2.5 + 4.0), 3.0) * smoothstep(.55, 1.0, uv.x);
  float px = p.x / aspect;
  vec2 q = vec2(px, uv.y);
  col += ribbon(q, .50, .022, 0.0, vec3(.75, .82, 1.0), vec3(.16, .22, .7)) * 1.25;
  col += ribbon(q, .66, .018, 2.4, vec3(.55, .45, 1.0), vec3(.26, .12, .62)) * .95;
  col += ribbon(q, .40, .04, 5.1, vec3(.25, .32, .95), vec3(.12, .08, .45)) * .5;
  // stars: one soft point per cell, randomly placed
  col += starLayer(p, 140.0, .965, 1.0) * vec3(.75, .82, 1.0);
  col += starLayer(p + 7.3, 60.0, .985, .7) * vec3(.6, .72, 1.0);
  // vignette
  float v = smoothstep(1.25, .25, length((uv - vec2(.55, .5)) * vec2(1.2, 1.0)));
  col *= .55 + .45 * v;
  col = col / (1.0 + col * .6);
  gl_FragColor = vec4(pow(col, vec3(.95)), 1.0);
}
`;

function Sky() {
  const { size } = useThree();
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: skyVertex, fragmentShader: skyFragment, depthWrite: false, depthTest: false,
    uniforms: { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  }), []);
  material.uniforms.uRes!.value.set(size.width, size.height);
  useFrame(({ clock }) => { material.uniforms.uTime!.value = clock.elapsedTime + 40; });
  return <mesh frustumCulled={false} renderOrder={-1} material={material}><planeGeometry args={[2, 2]} /></mesh>;
}

function seeded(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

function useGlowSprite() {
  return useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)'); gradient.addColorStop(.18, 'rgba(150,200,255,.9)'); gradient.addColorStop(.5, 'rgba(70,120,255,.25)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);
}

/* Low-poly wireframe terrain with glowing nodes, anchored to the lower-left. */
function Network() {
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  const { lines, nodes } = useMemo(() => {
    const random = seeded(7);
    const geometry = new THREE.PlaneGeometry(16, 12, 11, 9);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i);
      position.setXYZ(i, x + (random() - .5) * 1.25, y + (random() - .5) * 1.1, (random() - .5) * 1.6 + Math.sin(x * .5) * .6);
    }
    const wire = new THREE.WireframeGeometry(geometry);
    const wirePos = wire.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(wirePos.count * 3);
    for (let i = 0; i < wirePos.count; i++) {
      const x = wirePos.getX(i), y = wirePos.getY(i);
      // fade towards the right/top edges so it melts into the backdrop
      const fade = Math.max(0, Math.min(1, (1 - (x + 8) / 16) * 1.25)) * Math.max(0, Math.min(1, (1 - (y + 6) / 12) * 1.6));
      colors.set([.45 * fade, .58 * fade, .85 * fade], i * 3);
    }
    wire.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const nodeList: number[] = [];
    for (let i = 0; i < position.count; i++) if (random() > .8 && position.getX(i) < 4 && position.getY(i) < 3) nodeList.push(position.getX(i), position.getY(i), position.getZ(i));
    const points = new THREE.BufferGeometry(); points.setAttribute('position', new THREE.Float32BufferAttribute(nodeList, 3));
    geometry.dispose();
    return { lines: wire, nodes: points };
  }, []);
  const sprite = useGlowSprite();
  useFrame(({ clock }) => {
    if (!group.current) return;
    const t = clock.elapsedTime;
    group.current.rotation.z = -.08 + Math.sin(t * .05) * .02;
    group.current.rotation.y = .35 + Math.sin(t * .07) * .04;
  });
  return <group ref={group} position={[-viewport.width / 2 + 1.4, -viewport.height / 2 + .6, -2]} rotation={[-.95, .35, -.08]}>
    <lineSegments geometry={lines}><lineBasicMaterial vertexColors transparent opacity={.55} blending={THREE.AdditiveBlending} depthWrite={false} /></lineSegments>
    <points geometry={nodes}><pointsMaterial map={sprite} size={.9} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending} color="#9fc8ff" /></points>
  </group>;
}

/* Drifting dust caught in the light streams. */
function Dust({ sprite }: { sprite: THREE.Texture }) {
  const ref = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const random = seeded(19); const list: number[] = [];
    for (let i = 0; i < 420; i++) list.push((random() - .3) * 22, (random() - .5) * 12, (random() - .5) * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); return g;
  }, []);
  useFrame(({ clock }) => { if (ref.current) { ref.current.rotation.z = clock.elapsedTime * .004; ref.current.position.y = Math.sin(clock.elapsedTime * .1) * .15; } });
  return <points ref={ref} geometry={geometry}><pointsMaterial map={sprite} size={.09} color="#b4cbff" transparent opacity={.8} depthWrite={false} blending={THREE.AdditiveBlending} /></points>;
}

function SceneDust() { const sprite = useGlowSprite(); return <Dust sprite={sprite} />; }

export function SpaceScene({ animate }: { animate: boolean }) {
  return <div className="hud-scene" aria-hidden="true">
    <Canvas frameloop={animate ? 'always' : 'demand'} dpr={[1, 1.5]} camera={{ position: [0, 0, 10], fov: 50 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
      <Sky /><Network /><SceneDust />
    </Canvas>
  </div>;
}
