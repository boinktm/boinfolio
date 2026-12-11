/* Edit this file to change the copy shown in the HUD panels. */
export const profile = {
  name: 'BOINK',
  tagline: '3D · AUDIO · WEB',
  role: 'Digital artist and creative developer',
  about: [
    'I build things that live somewhere between a render, a song and a website: wireframe geometry, reactive audio, and interfaces that feel like hardware.',
    'Most of my work starts in Blender and DaVinci Resolve and ends up running in the browser with Three.js, shaders and Web Audio.',
  ],
  stats: [
    { label: 'BASE', value: 'EARTH // REMOTE' },
    { label: 'STATUS', value: 'OPEN TO WORK' },
    { label: 'FOCUS', value: 'REAL-TIME 3D' },
  ],
  expertise: [
    { group: '3D / MOTION', level: 0.9, items: ['Blender', 'Geometry Nodes', 'Cycles', 'Procedural modelling'] },
    { group: 'REAL-TIME WEB', level: 0.8, items: ['Three.js', 'React Three Fiber', 'GLSL shaders', 'TypeScript'] },
    { group: 'AUDIO', level: 0.7, items: ['Web Audio', 'Synthesis', 'Sound design', 'Music production'] },
    { group: 'POST / EDIT', level: 0.75, items: ['DaVinci Resolve', 'Compositing', 'Colour'] },
  ],
  /** Set an address to turn on the "Open channel" button in 04 // INQUIRY. */
  email: '',
  links: [] as { label: string; url: string }[],
};
