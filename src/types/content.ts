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
  /** Folder the save is filed under (one of hud.json's folders). Empty or missing: the root. */
  folder?: string;
  /** true shows the 3D viewer below the article. Off unless switched on. */
  showModel?: boolean;
  /** A YouTube video id shown (and autoplayed, muted) at the top of the save. */
  youtube?: string;
}
