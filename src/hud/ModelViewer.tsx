import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { OrbitControls, Html, useProgress } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Maximize2, RotateCcw, Box, Grid3x3 } from 'lucide-react';
import type { ProjectSaveFile } from '../types/content';
import { extensionOf, parseMediaRef, resolveMediaUrl, withBaseUrl, type SiteConfig } from '../content/media';
import { WireShape } from './WirePreview';

export const MODEL_EXTENSIONS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const;

/**
 * Resolve a project's modelUrl for this site. Accepts media references
 * ("content/media/x.glb", "drive:<id>/x.glb") or a full https:// URL.
 * Returns the URL to load and the file extension, which picks the loader.
 */
export function resolveModelUrl(modelUrl: string, config: SiteConfig = {}, resolve?: (ref: string) => string | null): { url: string; ext: string } | null {
  const clean = modelUrl.replace(/^\.?\//, '');
  const ref = parseMediaRef(clean);
  if (ref) return { url: (resolve ? resolve(clean) : resolveMediaUrl(clean, config)) ?? '', ext: extensionOf(ref.name) || 'glb' };
  if (/^https:\/\//i.test(modelUrl)) return { url: modelUrl, ext: extensionOf(modelUrl.split(/[?#]/)[0]!) || 'glb' };
  if (/^[A-Za-z0-9._/-]+$/.test(modelUrl) && !modelUrl.includes('..')) {
    return { url: withBaseUrl(`/${modelUrl.replace(/^\.?\//, '')}`), ext: extensionOf(modelUrl) || 'glb' };
  }
  return null;
}

export function useModel(url: string, ext: string): THREE.Object3D {
  if (ext === 'obj') return useLoader(OBJLoader, url);
  if (ext === 'fbx') return useLoader(FBXLoader, url);
  if (ext === 'stl') {
    const geometry = useLoader(STLLoader, url);
    return useMemo(() => { geometry.computeVertexNormals(); return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#c9d4e6', metalness: .2, roughness: .55 })); }, [geometry]);
  }
  const gltf = useLoader(GLTFLoader, url, loader => {
    const draco = new DRACOLoader(); draco.setDecoderPath(withBaseUrl('/draco/'));
    loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
  });
  return gltf.scene;
}

/* Loads a model, centres it on the floor, scales it to a common size and frames the camera. */
function LoadedModel({ url, ext, wire, color }: { url: string; ext: string; wire: boolean; color: string }) {
  const source = useModel(url, ext);
  const object = useMemo(() => source.clone(true), [source]);
  const wireMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: .85 }), [color]);
  const originals = useRef(new Map<THREE.Mesh, THREE.Material | THREE.Material[]>());
  useLayoutEffect(() => {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3()); const centre = box.getCenter(new THREE.Vector3());
    const scale = 2.8 / Math.max(size.x, size.y, size.z, 1e-6);
    object.scale.setScalar(scale);
    object.position.set(-centre.x * scale, -box.min.y * scale - 1.05, -centre.z * scale);
  }, [object]);
  useEffect(() => {
    object.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!originals.current.has(child)) originals.current.set(child, child.material);
      child.material = wire ? wireMaterial : originals.current.get(child)!;
    });
  }, [object, wire, wireMaterial]);
  return <primitive object={object} />;
}

function Loading() {
  const { progress } = useProgress();
  return <Html center><div className="viewer-loading">LOADING MESH // {Math.round(progress)}%</div></Html>;
}

export class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(previous: { resetKey: string }) { if (previous.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false }); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function Rig({ resetToken, controls }: { resetToken: number; controls: RefObject<OrbitControlsImpl | null> }) {
  const { camera } = useThree();
  useEffect(() => { camera.position.set(0, 1.6, 4.8); camera.lookAt(0, 0, 0); controls.current?.target.set(0, 0, 0); controls.current?.update(); }, [resetToken, camera, controls]);
  return null;
}

/** The project's hero viewer in the Works panel. */
export function ModelViewer({ project, animate, config, resolve }: { project: ProjectSaveFile; animate: boolean; config?: SiteConfig; resolve?: (ref: string) => string | null }) {
  const resolved = project.modelUrl ? resolveModelUrl(project.modelUrl, config, resolve) : null;
  return <OrbitViewer url={resolved?.url ?? ''} ext={resolved?.ext ?? 'glb'} color={project.iconColor || '#c8ff2e'} shape={project.iconModel} animate={animate} />;
}

/** A viewer for one model file: the hero above, inline <model> blocks in articles, and the Studio editor. */
export function OrbitViewer({ url, ext, color, shape = 'crystal', animate, compact = false }: {
  url: string; ext: string; color: string; shape?: ProjectSaveFile['iconModel']; animate: boolean; compact?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const [wire, setWire] = useState(!url);
  const [reset, setReset] = useState(0);
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setTouched(false); setFailed(false); setWire(!url); setReset(value => value + 1); }, [url]);
  const markFailed = useCallback(() => setFailed(true), []);
  const fallback = <><WireShape model={shape} color={color} solid={!wire} /><FailNote onFail={markFailed} /></>;
  const fullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void box.current?.requestFullscreen?.(); };

  return <div className={`wire-preview model-viewer ${url ? 'has-model' : ''} ${compact ? 'is-compact' : ''}`} ref={box}>
    <Canvas frameloop={animate || url ? 'always' : 'demand'} dpr={[1, 2]} camera={{ position: [0, 1.6, 4.8], fov: 40 }} onPointerDown={() => setTouched(true)} onWheel={() => setTouched(true)}>
      <fog attach="fog" args={['#05070d', 6, 14]} />
      <hemisphereLight args={['#dfe8ff', '#1a1530', 1.1]} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} />
      <directionalLight position={[-4, 2, -3]} intensity={.8} color="#c8ff2e" />
      {url
        ? <ModelBoundary resetKey={url} fallback={fallback}><Suspense fallback={<Loading />}><LoadedModel key={`${url}#${ext}`} url={url} ext={ext} wire={wire} color={color} /></Suspense></ModelBoundary>
        : <WireShape model={shape} color={color} solid={!wire} />}
      <group position={[0, -1.05, 0]}><gridHelper args={[10, 20, '#5d6b85', '#232a3a']} /></group>
      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.08} enablePan enableZoom minDistance={1.2} maxDistance={14} autoRotate={animate && !touched} autoRotateSpeed={1.2} />
      <Rig resetToken={reset} controls={controls} />
    </Canvas>
    <span className="wire-tag tl">{url ? (failed ? 'MESH LOAD FAILED // PLACEHOLDER' : `MESH // ${ext.toUpperCase()}`) : 'RENDER // WIREFRAME'}</span>
    {!compact && <span className="wire-tag br">DRAG ORBIT · WHEEL ZOOM · RIGHT-DRAG PAN</span>}
    <div className="viewer-tools">
      <div className="view-switch" role="group" aria-label="Render mode">
        <button type="button" aria-pressed={wire} onClick={() => setWire(true)}><Grid3x3 size={13} />WIRE</button>
        <button type="button" aria-pressed={!wire} onClick={() => setWire(false)}><Box size={13} />MATERIAL</button>
      </div>
      <button type="button" title="Reset view" aria-label="Reset view" onClick={() => { setTouched(false); setReset(value => value + 1); }}><RotateCcw size={14} /></button>
      <button type="button" title="Fullscreen" aria-label="Fullscreen viewer" onClick={fullscreen}><Maximize2 size={14} /></button>
    </div>
  </div>;
}

function FailNote({ onFail }: { onFail: () => void }) { useEffect(() => { onFail(); }, [onFail]); return null; }
