import { Component, useRef } from 'react';
import type { ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Group } from 'three';
import type { ProjectSaveFile } from '../../types/content';
interface Props { model: ProjectSaveFile['iconModel']; color: string; active: boolean; animate: boolean; }
function Model({ model, color, active, animate }: Props) {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (!group.current || !animate) return;
    group.current.rotation.y += Math.min(delta, .05) * (active ? .8 : .22);
    group.current.rotation.x += ((active ? .25 : .08) - group.current.rotation.x) * Math.min(delta * 5, 1);
  });
  const fill = <meshStandardMaterial color={color} metalness={.4} roughness={.4} flatShading transparent opacity={active ? .42 : .3} emissive={color} emissiveIntensity={active ? .35 : .15} depthWrite={false} />;
  const wire = <meshBasicMaterial color={color} wireframe transparent opacity={active ? 1 : .8} toneMapped={false} />;
  const shape = (geometry: ReactNode, props: Record<string, unknown> = {}, key?: number) => <group key={key} {...props}>
    <mesh>{fill}{geometry}</mesh><mesh>{wire}{geometry}</mesh>
  </group>;
  return <group ref={group} rotation={[.08, .5, .12]} scale={active ? 1.1 : 1}>
    {model === 'cube' && shape(<boxGeometry args={[1.15, 1.15, 1.15, 3, 3, 3]} />)}
    {model === 'crystal' && shape(<octahedronGeometry args={[1, 1]} />, { scale: [.8, 1.35, .8] })}
    {model === 'disc' && shape(<torusGeometry args={[.8, .3, 4, 6]} />, { rotation: [Math.PI / 2, .25, 0] })}
    {model === 'custom' && [-1, 0, 1].map((x, index) => shape(<boxGeometry args={[.42, index === 1 ? 1.7 : 1.05, .55, 1, 4, 1]} />, { position: [x * .52, index === 1 ? .22 : -.12, 0] }, x))}
  </group>;
}
class IconBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function SaveIcon(props: Props) {
  const fallback = <span className="icon-fallback" style={{ background: props.color }} />;
  return <div className="save-icon" aria-hidden="true"><IconBoundary fallback={fallback}>
    <Canvas dpr={[1, 1.25]} frameloop={props.animate ? 'always' : 'demand'} camera={{ position: [0, .4, 4], fov: 43 }} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }} fallback={fallback}>
      <ambientLight intensity={1.5} /><directionalLight position={[2, 3, 4]} intensity={4} /><pointLight position={[-3, 0, 2]} intensity={15} color="#b898ff" /><Model {...props} />
    </Canvas>
  </IconBoundary></div>;
}
