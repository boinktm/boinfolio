import { Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ModelBoundary, useModel } from './ModelViewer';

/** The brand globe as a real 3D model: centred, fitted to the frame and spinning. */
function Spinning({ url, ext, spin, tilt }: { url: string; ext: string; spin: number; tilt: number }) {
  const source = useModel(url, ext);
  const object = useMemo(() => source.clone(true), [source]);
  const turner = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const box = new THREE.Box3().setFromObject(object);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const scale = 1.35 / Math.max(sphere.radius, 1e-6);
    object.scale.setScalar(scale);
    object.position.copy(sphere.center).multiplyScalar(-scale);
  }, [object]);
  // One full turn every 10 seconds at spin 1.
  useFrame((_, delta) => { if (turner.current) turner.current.rotation.y += delta * spin * Math.PI * 2 / 10; });
  return <group rotation={[0, 0, -tilt * Math.PI / 180]}><group ref={turner}><primitive object={object} /></group></group>;
}

export function Globe({ url, ext, spin, tilt, animate, fallback }: {
  url: string; ext: string; spin: number; tilt: number; animate: boolean; fallback: ReactNode;
}) {
  return <div className="hud-globe" aria-hidden="true">
    <ModelBoundary resetKey={url} fallback={fallback}>
      <Canvas dpr={[1, 2]} gl={{ alpha: true, antialias: true }} camera={{ position: [0, 0, 4.4], fov: 35 }} frameloop={animate && spin ? 'always' : 'demand'}>
        <hemisphereLight args={['#dfe8ff', '#1a1530', 1.2]} />
        <directionalLight position={[3, 4, 5]} intensity={2.4} />
        <directionalLight position={[-4, -1, -3]} intensity={1} color="#7d5cff" />
        <Suspense fallback={null}><Spinning url={url} ext={ext} spin={animate ? spin : 0} tilt={tilt} /></Suspense>
      </Canvas>
    </ModelBoundary>
  </div>;
}
