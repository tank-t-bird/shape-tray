import * as THREE from 'three';
import { LDrawLoader } from './vendor/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from './vendor/LDrawConditionalLineMaterial.js';
import { SVGRenderer } from './vendor/SVGRenderer.js';

let renderer;
let vector = false;
try {
  renderer = new THREE.WebGLRenderer({alpha:true, antialias:true});
  renderer.setClearColor(0, 0);
} catch {
  renderer = new SVGRenderer();
  vector = true;
}

const scene = new THREE.Scene();
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.position.set(-3, 6, 4);
scene.add(sun);
const palette = new LDrawLoader().setConditionalLineMaterial(LDrawConditionalLineMaterial);
const ready = palette.preloadMaterials('/api/colors');
const cache = new Map();

export async function model(id) {
  await ready;
  if (cache.has(id)) {
    const hit = cache.get(id);
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  const loader = new LDrawLoader().setConditionalLineMaterial(LDrawConditionalLineMaterial);
  const response = await fetch('/api/model/' + encodeURIComponent(id));
  if (!response.ok) throw Error('Geometry unavailable');
  const source = await response.text();
  const packed = source.replace(/^0 FILE s\//gm, '0 FILE parts/s/')
    .replace(/^0 FILE 48\//gm, '0 FILE p/48/');
  // Each loader owns its edge-material maps, including conditional line materials.
  await loader.preloadMaterials('/api/colors');
  const group = await new Promise((resolve,reject) => loader.parse(packed,resolve,reject));
  group.rotation.x = Math.PI;
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) throw Error('Empty geometry');
  group.position.sub(box.getCenter(new THREE.Vector3()));
  group.updateMatrixWorld(true);
  const item = {group, source, radius: Math.max(1,box.getSize(new THREE.Vector3()).length()/2)};
  cache.set(id,item);
  if (cache.size > 18) {
    const key = cache.keys().next().value;
    cache.get(key).group.traverse(o => o.geometry?.dispose());
    cache.delete(key);
  }
  return item;
}

export async function picture(item, color, yaw=.69, pitch=.49, width=360, height=240) {
  const {group, radius} = item;
  group.traverse(o => {
    if (!o.material) return;
    if (vector && o.isLineSegments) o.visible = !o.isConditionalLine && !o.material.isShaderMaterial;
    for (const m of [].concat(o.material)) {
      if (m.userData.code === '16' && m.color) m.color.set(color);
    }
  });
  const aspect = width/height;
  const span = radius * .96;
  const camera = new THREE.OrthographicCamera(-span*aspect,span*aspect,span,-span,.01,radius*12);
  const cp = Math.cos(pitch);
  camera.position.set(Math.sin(yaw)*cp, Math.sin(pitch), Math.cos(yaw)*cp).multiplyScalar(radius*4);
  camera.lookAt(0,0,0);
  // Fit the projected geometry, including slender parts, to the viewing area.
  camera.updateMatrixWorld();
  const box = new THREE.Box3().setFromObject(group);
  const projected = new THREE.Box3();
  for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y])
    for (const z of [box.min.z,box.max.z]) projected.expandByPoint(new THREE.Vector3(x,y,z).project(camera));
  camera.zoom = .82 / Math.max(projected.max.x, projected.max.y, .01);
  camera.updateProjectionMatrix();
  renderer.setSize(width,height);
  scene.add(group);
  try { renderer.render(scene,camera); } finally { scene.remove(group); }
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!vector) ctx.drawImage(renderer.domElement,0,0);
  else {
    const svg = renderer.domElement.cloneNode(true);
    svg.style.backgroundColor = 'transparent';
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type:'image/svg+xml'}));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      ctx.drawImage(img,0,0);
    } finally { URL.revokeObjectURL(url); }
  }
  return canvas;
}
