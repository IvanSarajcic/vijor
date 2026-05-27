import * as THREE from 'three';
import { COLS, ROWS, FW, FH, vCount, vtx, px, py, pz, getPinnedRows } from './Cloth.js';
import { makeTexture } from './flags.js';
import { POLE_TOP_Y } from './Scene.js';

export class Flag {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(vCount * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);

    const uvs = new Float32Array(vCount * 2);
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      uvs[vtx(c,r)*2] = c / COLS;
      uvs[vtx(c,r)*2+1] = 1 - r / ROWS;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const triIdx = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a=vtx(c,r), b=vtx(c+1,r), d=vtx(c,r+1), e=vtx(c+1,r+1);
      triIdx.push(a,b,e, a,e,d);
    }
    geo.setIndex(triIdx);
    geo.computeVertexNormals();

    this.mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.82 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    // hoist top ring sits just below the finial
    this.mesh.position.set(0.05, POLE_TOP_Y - 0.12, 0);
    scene.add(this.mesh);

    this.posAttr = posAttr;
    this.geo = geo;
    this.numRings = 3;

    const ringMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.3, metalness: 0.9 });
    this.ringMeshes = Array.from({ length: 5 }, () => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 7, 14), ringMat);
      m.rotation.y = Math.PI / 2;
      scene.add(m);
      return m;
    });

    this.setTexture('pl');
  }

  async setTexture(key) {
    const tex = await makeTexture(THREE, key);
    if (this.mat.map) this.mat.map.dispose();
    this.mat.map = tex;
    this.mat.needsUpdate = true;
  }

  setTextureFromURL(url) {
    const loader = new THREE.TextureLoader();
    loader.load(url, (tex) => {
      if (this.mat.map) this.mat.map.dispose();
      this.mat.map = tex;
      this.mat.needsUpdate = true;
    });
  }

  setNumRings(n) { this.numRings = n; }

  update() {
    for (let i = 0; i < vCount; i++) this.posAttr.setXYZ(i, px[i], py[i], pz[i]);
    this.posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();

    const rows = getPinnedRows(this.numRings);
    this.ringMeshes.forEach((m, i) => {
      if (i < this.numRings) {
        const vi = vtx(0, rows[i]);
        m.position.set(
          this.mesh.position.x + px[vi],
          this.mesh.position.y + py[vi],
          this.mesh.position.z + pz[vi]
        );
        m.visible = true;
      } else {
        m.visible = false;
      }
    });
  }
}
