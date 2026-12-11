import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ProjectSaveFile } from '../types/content';

/* Placeholder mesh shown when a project has no 3D file of its own. */
export function WireShape({ model, color, solid = false }: { model: ProjectSaveFile['iconModel']; color: string; solid?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const geometry = useMemo(() => {
    switch (model) {
      case 'cube': return new THREE.BoxGeometry(1.5, 1.5, 1.5, 2, 2, 2);
      case 'disc': return new THREE.TorusGeometry(1, .34, 8, 18);
      case 'custom': return new THREE.OctahedronGeometry(1.15, 1);
      default: return new THREE.IcosahedronGeometry(1.15, 0);
    }
  }, [model]);
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry, 1), [geometry]);
  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.rotation.x = Math.sin(clock.elapsedTime * .4) * .18 + .25;
    group.current.position.y = .35 + Math.sin(clock.elapsedTime * .9) * .06;
  });
  return <>
    <group ref={group}>
      {solid
        ? <mesh geometry={geometry}><meshStandardMaterial color="#d9dee8" emissive={color} emissiveIntensity={.08} metalness={.35} roughness={.4} flatShading /></mesh>
        : <mesh geometry={geometry}><meshBasicMaterial color={color} transparent opacity={.06} depthWrite={false} /></mesh>}
      <lineSegments geometry={edges}><lineBasicMaterial color={solid ? '#0b0f18' : color} transparent opacity={solid ? .5 : .95} /></lineSegments>
      {!solid && <points geometry={geometry}><pointsMaterial color="#ffffff" size={.06} /></points>}
    </group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.04, 0]}><ringGeometry args={[1.25, 1.29, 48]} /><meshBasicMaterial color={color} transparent opacity={.5} /></mesh>
  </>;
}
