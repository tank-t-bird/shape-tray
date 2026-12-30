import * as THREE from 'three';
import {model} from './viewer.js';

function csv(entries) {
  const rows = [['LDraw ID','Name','Category','Saved color','RGB']];
  for (const {part,color} of entries) {
    rows.push([part.id,part.name,part.category,color?.name || '',color?.hex || '']);
  }
  const quote = value => '"' + value.replaceAll('"','""') + '"';
  return new Blob(['\uFEFF',rows.map(row => row.map(quote).join(',')).join('\r\n'),'\r\n'],
    {type:'text/csv;charset=utf-8'});
}

function printable(n) { return String(Number(n.toFixed(5))); }

function glbPart(item, part, color) {
  const node = new THREE.Group();
  node.name = part.id + ' - ' + part.name;
  node.userData = {ldrawPart:part.id, savedColor:color};
  const materials = new Map();
  function exportMaterial(source) {
    if (!materials.has(source)) {
      const copy = source.clone();
      if (copy.userData.code === '16') copy.color.set(color?.hex || '#a0a5a9');
      materials.set(source,copy);
    }
    return materials.get(source);
  }
  item.group.traverse(child => {
    if (!child.isMesh) return;
    const material = Array.isArray(child.material) ? child.material.map(exportMaterial) : exportMaterial(child.material);
    const mesh = new THREE.Mesh(child.geometry,material);
    mesh.applyMatrix4(child.matrixWorld);
    node.add(mesh);
  });
  return node;
}

export async function exportList(entries, format, status) {
  if (format === 'csv') return csv(entries);
  const files = new Map();
  const top = ['0 FILE shortlist.ldr','0 Shape Tray shortlist','0 Name: shortlist.ldr','0 !LDRAW_ORG Model'];
  const scene = new THREE.Scene();
  scene.name = 'Shape Tray shortlist';
  let cursor = 0;
  for (const [i,{part,color}] of entries.entries()) {
    status('Preparing ' + (i+1) + ' of ' + entries.length + ' · ' + part.id);
    const item = await model(part.id);
    const box = new THREE.Box3().setFromObject(item.group,true);
    const dx = cursor - box.min.x, dy = -box.min.y;
    cursor += box.max.x - box.min.x + 20;
    for (const section of item.source.split(/^0 FILE /m).slice(1)) {
      const end = section.indexOf('\n');
      const file = section.slice(0,end).trim();
      if (files.has(file)) continue;
      if (format === 'mpd') files.set(file,'0 FILE ' + section.trimEnd());
      else files.set(file,section.split(/\r?\n/).filter(line => /^0 (Author:|!LICENSE |!HISTORY )/.test(line)));
    }
    if (format === 'mpd') {
      // Undo the viewer's Y/Z inversion to express the translation in LDraw coordinates.
      const origin = item.group.position;
      const offset = [origin.x+dx,-(origin.y+dy),-origin.z].map(printable).join(' ');
      const code = color ? '0x2' + color.hex.slice(1).toUpperCase() : '16';
      top.push('1 ' + code + ' ' + offset + ' 1 0 0 0 1 0 0 0 1 ' + part.id + '.dat');
    } else {
      const node = glbPart(item,part,color);
      node.position.set(dx,dy,0);
      scene.add(node);
    }
  }
  if (format === 'mpd') {
    return new Blob([[...top,...files.values(),'0 NOFILE',''].join('\n')],{type:'text/plain;charset=utf-8'});
  }
  // glTF distances are metres. Each LDraw unit is 0.4 mm.
  const assembly = new THREE.Group();
  assembly.add(...[...scene.children]);
  assembly.scale.setScalar(.0004);
  scene.add(assembly);
  scene.userData = {
    source:'https://library.ldraw.org/', conversion:'LDraw geometry converted to glTF by Shape Tray',
    licenses:['https://creativecommons.org/licenses/by/2.0/','https://creativecommons.org/licenses/by/4.0/'],
    ldrawFileCredits:Object.fromEntries(files)
  };
  const {GLTFExporter} = await import('./vendor/GLTFExporter.js');
  const bytes = await new GLTFExporter().parseAsync(scene,{binary:true});
  return new Blob([bytes],{type:'model/gltf-binary'});
}
