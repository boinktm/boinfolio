import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { ProjectSaveFile } from '../lib/content';

// The site's own viewer (three.js), loaded only when a model is on screen.
const OrbitViewer = lazy(() => import('../../../src/hud/ModelViewer').then(module => ({ default: module.OrbitViewer })));

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function ModelPreview({ url, ext, color, shape, compact = false }: {
  url: string; ext: string; color: string; shape?: ProjectSaveFile['iconModel']; compact?: boolean;
}) {
  const fallback = <div className={`model-fallback ${compact ? 'is-compact' : ''}`}><span>3D PREVIEW UNAVAILABLE</span></div>;
  return <Boundary key={url} fallback={fallback}>
    <Suspense fallback={<div className={`model-fallback ${compact ? 'is-compact' : ''}`}><span>LOADING VIEWER…</span></div>}>
      <OrbitViewer url={url} ext={ext} color={color} shape={shape} animate compact={compact} />
    </Suspense>
  </Boundary>;
}
