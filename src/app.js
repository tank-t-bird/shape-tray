import {model, picture} from './viewer.js';

const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent:text ?? ''});
const groups = new Map();
let catalog, results = [], visible = 0, shortlistOnly = false, current, geometry;
let yaw, pitch, revision = 0, frame = 0;
function readShortlist() {
  const list = new Map();
  for (const entry of JSON.parse(localStorage.getItem('ldraw.shortlist') || '[]')) {
    if (typeof entry === 'string') list.set(entry, null);
    else if (entry && typeof entry.id === 'string') {
      const color = entry.color;
      list.set(entry.id, color && /^#[0-9a-f]{6}$/i.test(color.hex) && typeof color.name === 'string' ? color : null);
    }
  }
  return list;
}
let saved;
try { saved = readShortlist(); } catch { saved = new Map(); }
let exporting = false;

function storePart(remove = false) {
  try {
    const next = readShortlist();
    if (remove) next.delete(current.id);
    else next.set(current.id, JSON.parse($('partColor').value));
    localStorage.setItem('ldraw.shortlist', JSON.stringify(Array.from(next, ([id,color]) => ({id,color}))));
    saved = next;
    saveLabel();
  } catch {
    $('save').textContent = 'Could not save changes. Try again.';
    colorOptions(current);
  }
}

function colorOptions(part) {
  const select = $('partColor');
  select.replaceChildren(new Option('No saved color','null'));
  const preview = $('paint').value;
  const match = Object.values(catalog.colors).find(([,hex]) => '#' + hex.toLowerCase() === preview);
  const add = (label, color) => select.add(new Option(label, JSON.stringify(color)));
  add('Preview · ' + (match?.[0] || preview), {name:match?.[0] || 'Custom',hex:preview});
  for (const id of [...part.colors].sort((a,b) => catalog.colors[a][0].localeCompare(catalog.colors[b][0]))) {
    const [name,hex] = catalog.colors[id];
    add(name,{name,hex:'#' + hex.toLowerCase()});
  }
  const savedColor = saved.get(part.id) || null;
  const value = JSON.stringify(savedColor);
  if (!Array.from(select.options).some(o => o.value === value)) add(savedColor.name, savedColor);
  select.value = value;
}

function addGroup(name, field, options) {
  const section = el('details'), box = el('div'), selected = new Set();
  box.className = 'options';
  section.open = true;
  section.append(el('summary',name),box);
  $('filters').append(section);
  groups.set(name,{field,selected});
  for (const [value,title,hex] of options) {
    const label = el('label'), input = el('input');
    input.type = 'checkbox';
    input.value = value;
    input.onchange = () => {
      if (input.checked) selected.add(value); else selected.delete(value);
      if (field === 'colors') updatePresets();
      refresh();
    };
    label.append(input);
    if (hex) {
      const swatch = el('i'); swatch.className = 'swatch';
      swatch.style.backgroundColor = '#' + hex;
      label.append(swatch);
    }
    label.append(title);
    box.append(label);
  }
}

function updatePresets() {
  const presets = $('presets');
  presets.replaceChildren();
  for (const id of groups.get('Available in').selected) {
    const [name, hex] = catalog.colors[id];
    const button = el('button', name);
    const color = '#' + hex.toLowerCase();
    button.style.backgroundColor = color;
    const [r, g, b] = hex.match(/../g).map(channel => {
      const s = parseInt(channel, 16) / 255;
      return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
    });
    button.style.color = r * .2126 + g * .7152 + b * .0722 > .179 ? '#101010' : '#fff';
    button.dataset.color = color;
    button.setAttribute('aria-pressed', String($('paint').value === color));
    button.onclick = () => {
      $('paint').value = color;
      $('paint').dispatchEvent(new Event('change'));
    };
    presets.append(button);
  }
  presets.hidden = !presets.childElementCount;
}

const queue = new Set();
let working = false;
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) queue.add(entry.target);
    else queue.delete(entry.target);
  }
  drain();
}, {root:document.querySelector('main'), rootMargin:'100px'});

async function drain() {
  if (working) return;
  working = true;
  while (queue.size) {
    const art = queue.values().next().value;
    queue.delete(art);
    if (!art.isConnected || art.firstElementChild) continue;
    try {
      const item = await model(art.dataset.id);
      if (!art.isConnected) continue;
      const color = shortlistOnly && saved.get(art.dataset.id)?.hex;
      const canvas = await picture(item,color || $('paint').value);
      art.replaceChildren(canvas);
      observer.unobserve(art);
    } catch (error) {
      art.textContent = 'Preview unavailable';
      console.warn(art.dataset.id,error);
    }
    await new Promise(resolve => setTimeout(resolve,0));
  }
  working = false;
}

function more() {
  for (const part of results.slice(visible,visible+40)) {
    const card = el('button'), art = el('span','Loading preview…'), caption = el('span');
    card.className = 'card'; art.className = 'art'; caption.className = 'caption';
    art.dataset.id = part.id;
    card.classList.toggle('bookmarked', saved.has(part.id));
    caption.append(el('small',part.category+' · '+part.id),el('strong',part.name));
    if (shortlistOnly && saved.get(part.id)) caption.append(el('small',saved.get(part.id).name));
    card.append(art,caption);
    card.onclick = () => inspect(part);
    $('grid').append(card);
    observer.observe(art);
    visible++;
  }
  $('more').hidden = visible >= results.length;
}

function refresh() {
  observer.disconnect(); queue.clear();
  const query = $('search').value.trim().toLowerCase();
  results = catalog.parts.filter(part => {
    if (shortlistOnly && !saved.has(part.id)) return false;
    if (query && !(part.id+' '+part.name).toLowerCase().includes(query)) return false;
    for (const {field,selected} of groups.values()) {
      if (selected.size && ![].concat(part[field]).some(v => selected.has(v))) return false;
    }
    return true;
  });
  $('chips').replaceChildren();
  for (const input of document.querySelectorAll('#filters input:checked')) {
    const chip = el('button',input.parentElement.textContent+' ×');
    chip.title = 'Remove filter'; chip.onclick = () => input.click();
    $('chips').append(chip);
  }
  $('grid').replaceChildren(); visible = 0;
  document.querySelector('main').scrollTop = 0;
  $('count').textContent = results.length.toLocaleString()+' matching parts';
  if (!results.length) $('grid').append(el('p',shortlistOnly && !saved.size ?
    'Open a part and save it here.' : 'No matching parts. Try clearing a filter.'));
  more();
}

function showTab(shortlist) {
  shortlistOnly = shortlist;
  $('exports').hidden = !shortlist;
  $('all').setAttribute('aria-pressed',String(!shortlist));
  $('saved').setAttribute('aria-pressed',String(shortlist));
  $('heading').textContent = shortlist ? 'Shortlist' : 'Parts library';
  refresh();
}

function saveLabel() {
  $('savedCount').textContent = saved.size;
  $('download').disabled = exporting || !saved.size;
  $('savedCount').hidden = !saved.size;
  if (current) {
    const art = document.querySelector('.art[data-id="' + CSS.escape(current.id) + '"]');
    art?.parentElement.classList.toggle('bookmarked', saved.has(current.id));
  }
  $('save').textContent = saved.has(current?.id) ? 'Remove from shortlist' : 'Save to shortlist';
}

async function draw() {
  if (!geometry || !$('detail').open) return;
  const version = ++revision;
  const color = JSON.parse($('partColor').value)?.hex || $('paint').value;
  const canvas = await picture(geometry,color,yaw,pitch,720,480);
  if (version === revision) $('stage').replaceChildren(canvas);
}
function scheduleDraw() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; draw().catch(console.warn); });
}
async function inspect(part) {
  current = part; geometry = null; revision++;
  colorOptions(part);
  yaw = .69; pitch = .49;
  $('title').textContent = part.name; $('meta').textContent = part.category+' · '+part.id;
  $('details').textContent = part.traits.join(' · ');
  $('known').textContent = part.colors.map(id => catalog.colors[id][0]).sort().join(', ') || 'No inventory color match.';
  $('stage').textContent = 'Loading geometry…'; saveLabel();
  $('detail').showModal();
  try {
    const item = await model(part.id);
    if (current !== part || !$('detail').open) return;
    geometry = item; await draw();
  } catch { if (current === part) $('stage').textContent = 'Geometry unavailable.'; }
}
function rotate(dx,dy) {
  yaw += dx; pitch = Math.max(-1.55,Math.min(1.55,pitch+dy)); scheduleDraw();
}
let drag;
$('stage').onpointerdown = e => {
  drag = [e.clientX,e.clientY]; $('stage').setPointerCapture(e.pointerId);
};
$('stage').onpointermove = e => {
  if (!drag) return;
  rotate((drag[0]-e.clientX)*.014,(e.clientY-drag[1])*.014);
  drag = [e.clientX,e.clientY];
};
$('stage').onlostpointercapture = () => { drag = null; };
$('stage').onkeydown = e => {
  const step = {ArrowLeft:[-.2,0],ArrowRight:[.2,0],ArrowUp:[0,.2],ArrowDown:[0,-.2]}[e.key];
  if (step) { e.preventDefault(); rotate(...step); }
};
$('home').onclick = () => { yaw = .69; pitch = .49; scheduleDraw(); };
$('close').onclick = () => $('detail').close();
$('detail').onclose = () => {
  revision++; geometry = null;
  if (shortlistOnly) refresh();
};
$('save').onclick = () => storePart(saved.has(current.id));
$('partColor').onchange = () => {
  if (saved.has(current.id)) storePart();
  scheduleDraw();
};
$('download').onclick = async () => {
  if (exporting || !saved.size) return;
  exporting = true; saveLabel();
  const status = message => { $('exportStatus').textContent = message; };
  try {
    const byId = new Map(catalog.parts.map(p => [p.id,p]));
    const entries = Array.from(saved, ([id,color]) => {
      const part = byId.get(id);
      if (!part) throw Error('Missing catalog entry: ' + id);
      return {part,color};
    });
    const format = $('format').value;
    status('Preparing download…');
    const {exportList} = await import('./export.js');
    const blob = await exportList(entries, format, status);
    const link = el('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'shape-tray-shortlist.' + format;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    status(format.toUpperCase() + ' ready · ' + entries.length + ' parts');
  } catch (e) { status('Export failed. ' + e.message); }
  finally { exporting = false; saveLabel(); }
};
window.addEventListener('storage', e => {
  if (e.key !== 'ldraw.shortlist' && e.key !== null) return;
  saved = readShortlist(); saveLabel();
  if ($('detail').open) { colorOptions(current); scheduleDraw(); }
  if (catalog) refresh();
});
$('reset').onclick = () => {
  for (const input of document.querySelectorAll('#filters input')) input.checked = false;
  for (const g of groups.values()) g.selected.clear();
  updatePresets();
  $('search').value = ''; refresh();
};
$('search').oninput = () => refresh();
$('size').oninput = () => document.documentElement.style.setProperty('--card',$('size').value+'px');
$('paint').onchange = () => {
  for (const button of $('presets').children) {
    button.setAttribute('aria-pressed', String(button.dataset.color === $('paint').value));
  }
  refresh();
};
$('more').onclick = more; $('all').onclick = () => showTab(false); $('saved').onclick = () => showTab(true);

try {
  catalog = await (await fetch('/api/catalog')).json();
  const names = a => a.map(s => [s,s]);
  addGroup('Shape','traits',names(['Round','Wedge-shaped','Curved','Rectangular','Sloped']));
  addGroup('Category','category',names([...new Set(catalog.parts.map(p => p.category))].sort()));
  addGroup('Surface','traits',names(['Smooth','Studded','Textured']));
  addGroup('Connections','traits',names(['Has a hole','Clip','Hinge','Axle','Pin']));
  const used = new Set(catalog.parts.flatMap(p => p.colors));
  addGroup('Available in','colors',Object.entries(catalog.colors).filter(([id]) => used.has(id))
    .map(([id,[name,hex]]) => [id,name,hex]).sort((a,b) => a[1].localeCompare(b[1])));
  saveLabel(); refresh();
} catch (error) { $('count').textContent = 'Could not load the local catalog. Reload to retry.'; console.error(error); }
