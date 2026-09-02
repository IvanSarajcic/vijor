import * as THREE from 'three';
import { COLS, ROWS, FW, FH, vCount, vtx, px, py, pz, getPinnedRows } from './Cloth.js';
import { makeTexture } from './flags.js';
import { POLE_TOP_Y, GROUND_Y, FLAG_DROP } from './Scene.js';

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
    // hoist top ring sits just below the finial; FLAG_DROP controls the gap
    this.mesh.position.set(0.05, POLE_TOP_Y - FLAG_DROP, 0);
    scene.add(this.mesh);

    this.posAttr = posAttr;
    this.geo = geo;
    this.numRings = 3;
    this.mount = 'rings';

    const ringMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.3, metalness: 0.9 });
    this.ringMeshes = Array.from({ length: 5 }, () => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 7, 14), ringMat);
      m.rotation.y = Math.PI / 2;
      scene.add(m);
      return m;
    });

    // halyard rope: pole-top pulley → top carabiner → bottom carabiner → cleat
    const ropeGeo = new THREE.BufferGeometry();
    ropeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3), 3));
    this.rope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0xe8e2d0 }));
    this.rope.visible = false;
    scene.add(this.rope);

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
  setMount(mode) { this.mount = mode; }

  // world position of hoist-edge vertex at row r
  _hoistPos(r) {
    const vi = vtx(0, r);
    return [this.mesh.position.x + px[vi],
            this.mesh.position.y + py[vi],
            this.mesh.position.z + pz[vi]];
  }

  update() {
    for (let i = 0; i < vCount; i++) this.posAttr.setXYZ(i, px[i], py[i], pz[i]);
    this.posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();

    if (this.mount === 'halyard') this._updateHalyard();
    else this._updateRings();
  }

  _updateRings() {
    this.rope.visible = false;
    const rows = getPinnedRows(this.numRings);
    this.ringMeshes.forEach((m, i) => {
      if (i < this.numRings) {
        m.position.set(...this._hoistPos(rows[i]));
        m.visible = true;
      } else {
        m.visible = false;
      }
    });
  }

  _updateHalyard() {
    // two carabiners: top hoist corner + bottom hoist corner
    const top = this._hoistPos(0), bot = this._hoistPos(ROWS);
    this.ringMeshes.forEach((m, i) => {
      if (i === 0) { m.position.set(...top); m.visible = true; }
      else if (i === 1) { m.position.set(...bot); m.visible = true; }
      else m.visible = false;
    });
    // rope runs along the pole: pulley at top → carabiners → cleat near base
    const p = this.rope.geometry.attributes.position;
    p.setXYZ(0, 0, POLE_TOP_Y, 0);
    p.setXYZ(1, top[0], top[1], top[2]);
    p.setXYZ(2, bot[0], bot[1], bot[2]);
    p.setXYZ(3, 0, GROUND_Y + 0.4, 0);
    p.needsUpdate = true;
    this.rope.visible = true;
  }
}
