export interface ProjectSaveFile {
  id: string;
  title: string;
  slug: string;
  category: 'GameDev' | 'Web' | '3D Art' | 'Audio';
  sizeKB: number;
  releaseDate: string;
  iconModel: 'cube' | 'crystal' | 'disc' | 'custom';
  iconColor: string;
  summary: string;
  tags: string[];
  bannerUrl?: string;
  /** Optional 3D file shown in the Works viewer: content/models/name.glb (also .gltf, .obj, .fbx, .stl). */
  modelUrl?: string;
  contentFile: string;
}
