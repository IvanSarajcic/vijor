const THREE = window.THREE;
if (!THREE) throw new Error('THREE global not found — three.min.js must load before src/main.js');
export default THREE;
export const {
  WebGLRenderer, Scene, PerspectiveCamera, FogExp2,
  AmbientLight, DirectionalLight,
  Mesh, Line, LineBasicMaterial,
  CylinderGeometry, PlaneGeometry, TorusGeometry, BufferGeometry,
  BufferAttribute, DynamicDrawUsage,
  MeshStandardMaterial, CanvasTexture, DoubleSide, TextureLoader, SphereGeometry,
} = THREE;
