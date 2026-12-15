'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const createStudentImageLoader = require('./student-image-loader.cjs');

const core = [
  't_grass', 't_dirt', 't_water', 't_sand', 't_pave', 't_mud',
  'tree1', 'tree2', 'tree3', 'pine1', 'pine2',
  'mt_big', 'mt_mid', 'mt_hill', 'cityhall', 'house4a', 'b_house1'
];

function replaceOne(source, before, after) {
  const index = source.indexOf(before);
  if (index < 0 || source.indexOf(before, index + before.length) >= 0) {
    throw new Error('Expected one source match: ' + before.slice(0, 100));
  }
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function replaceSection(source, start, end, replacement) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  if (a < 0 || b < 0) throw new Error('Source section missing: ' + start);
  return source.slice(0, a) + replacement + source.slice(b);
}

function optimize(root) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  const write = (file, source) => fs.writeFileSync(path.join(root, file), source);
  const packed = Object.create(null);
  let bytes = 0;
  for (const name of core) {
    const data = fs.readFileSync(path.join(root, 'assets', name + '.webp'));
    bytes += data.length;
    packed[name] = 'data:image/webp;base64,' + data.toString('base64');
  }
  if (bytes > 400000) throw new Error('Startup map images exceed the 400 KB budget');
  const pack = 'window.ECO_STARTUP_MAP_IMAGES = ' + JSON.stringify(packed) + ';\n';
  const packName = 'startup-map-' + createHash('sha256').update(pack).digest('hex').slice(0, 12) + '.js';

  let html = read('index.html');
  html = replaceOne(html, '<script src="eco-model.js?', '<script src="' + packName + '"></script>\n<script src="eco-model.js?');
  html = replaceOne(html, 'src="assets/bd1.webp" ', '');
  html = replaceOne(html, 'id="elderimg" src="assets/ub_siwoo_h.webp"', 'id="elderimg"');
  html = replaceSection(html, 'const FILES=Object.keys(META)', 'const MTM=', '');
  html = replaceSection(html, 'function need(n){', 'Object.assign(META,{"hall_2"', `
${createStudentImageLoader.toString()}
const legacyEcoSvg = new Set(['eco_water','eco_recycler','eco_share','eco_solarfarm','eco_windfarm','eco_hydrogen','eco_bio','eco_purifier','eco_civic','eco_office','eco_lakepark']);
const need = createStudentImageLoader({
  images: IMG,
  packed: window.ECO_STARTUP_MAP_IMAGES || {},
  createImage: () => new Image(),
  source: name => {
    const art = window.EcoCityArt?.images[name];
    if (art) return 'assets/' + art.file;
    if (name === 'eco_civic_v2' || name === 'eco_office_v2') return 'assets/' + name + '.png';
    return 'assets/' + name + (legacyEcoSvg.has(name) ? '.svg' : '.webp');
  }
});
function canvasImage(name, dimmed = false) {
  if (!IMG[name]) {
    need(name);
    return null;
  }
  if (!dimmed) return IMG[name];
  if (!DIM[name]) makeDim(name);
  return DIM[name] || IMG[name];
}
`);
  html = replaceSection(html, 'function loadAll(){', 'function makeDim(', `function loadAll() {
  // Decode the starter tiles before painting. Scenery and buildings decode on sight.
  return Promise.all(['t_grass', 't_water', 't_dirt'].map(need));
}
`);
  html = replaceOne(html, 'loadAll().then(()=>{TREE_KINDS.concat(["rock1","rock2"],Object.keys(MTM)).forEach(makeDim);', 'loadAll().then(()=>{');
  html = replaceSection(html, '  const oldNeed=need;', '  ecoFacilityArt=window.EcoCityArt.install', '');
  html = replaceOne(html, 'screen:toScreen,ctx,scale:()=>view.z,images:IMG', 'screen:toScreen,viewport:()=>({width:W,height:H}),ctx,scale:()=>view.z,images:IMG');
  html = replaceOne(html, '(IMG.t_mud||(need("t_mud"),IMG.t_sand)):IMG[tileImg(tt)];if(im)ctx.drawImage(im,sx-a-0.6,sy-0.6,a*2+1.2,b*2+1.2);', `
      (canvasImage("t_mud") || canvasImage("t_sand")) : canvasImage(tileImg(tt));
    if (im) ctx.drawImage(im,sx-a-0.6,sy-0.6,a*2+1.2,b*2+1.2);
    else {
      diamondPath(sx,sy+b,a+.3,b+.3);
      ctx.fillStyle = tt === "w" ? "#95c8dc" : tt === "s" || tt === "p" ? "#d9ceb2" : "#7b9d5d";
      ctx.fill();
    }
    `.trimEnd());
  html = replaceOne(html, 'const im=IMG[x.type==="park"?"t_grass":(x.type==="hall"||x.type==="nori"||x.type==="fest")?"t_dirt":"t_pave"];', 'const im=canvasImage(x.type==="park"?"t_grass":(x.type==="hall"||x.type==="nori"||x.type==="fest")?"t_dirt":"t_pave");');
  html = replaceOne(html, 'if(x.type==="park"&&IMG.t_sand)', 'if(x.type==="park"&&canvasImage("t_sand"))');
  html = replaceOne(html, 'const im=inZone(d.r,d.c)?IMG[d.img]:DIM[d.img];', 'const im=canvasImage(d.img,!inZone(d.r,d.c));');
  html = replaceOne(html, 'const im=lit?IMG[d.img]:(DIM[d.img]||IMG[d.img]);if(!im)return;const z=view.z,', 'const z=view.z,');
  html = replaceOne(html, 'if(x>W||y>H||x+w*z<0||y+h*z<0)return;\n      if(d.flip)', 'if(x>W||y>H||x+w*z<0||y+h*z<0)return;\n      const im=canvasImage(d.img,!lit);if(!im)return;\n      if(d.flip)');
  html = replaceOne(html, 'const m=META[nm],im=IMG[nm];if(!im)return;const p=wpos(x.r+dr,x.c+dc);', 'const m=META[nm],im=canvasImage(nm);if(!im||!m)return;const p=wpos(x.r+dr,x.c+dc);');
  html = replaceOne(html, 'if(!G4||!S||IMG.logi4)return;const im=IMG.truck4_f', 'if(!G4||!S||IMG.logi4||!bList().some(x=>x.type==="store4"&&(x.lv||1)>=2&&!x.building))return;const im=IMG.truck4_f');
  html = replaceOne(html, '  let im=IMG[img],M=META[img];if(!im||!M)', '  if (!Object.keys(H).length) return;\n  let im=IMG[img],M=META[img];if(!im||!M)');
  html = replaceOne(html, 'eco-art.js?v=20261211-2', 'eco-art.js?v=20261215-1');
  html = replaceOne(html, 'eco-ui.js?v=20261211-2', 'eco-ui.js?v=20261215-1');

  let art = read('eco-art.js');
  art = replaceOne(art, '      if(!L.image){B.need(L.name);return true;}\n      const C=B.ctx,z=B.scale(),p=screen({x:L.R.x,y:L.R.y}),q=screen(L.ground),R=L.R;', `      const C=B.ctx,z=B.scale(),p=screen({x:L.R.x,y:L.R.y}),R=L.R;
      const viewport=B.viewport?.();
      if(viewport&&(p.x>viewport.width||p.y>viewport.height||p.x+R.w*z<0||p.y+R.h*z<0))return true;
      if(!L.image){B.need(L.name);return true;}
      const q=screen(L.ground);`);

  let ui = read('eco-ui.js');
  ui = replaceOne(ui, `      return '<img src="' + attr(src) + '" alt="" draggable="false">';`,
    `      const image = global.ECO_STARTUP_MAP_IMAGES?.[d.img] || src;
      return '<img src="' + attr(image) + '" alt="" draggable="false" loading="lazy" decoding="async" fetchpriority="low">';`);

  for (const [, content] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (content.trim()) new vm.Script(content);
  }
  new vm.Script(art);
  new vm.Script(ui);
  write(packName, pack);
  write('eco-art.js', art);
  write('eco-ui.js', ui);
  write('index.html', html);
  return { packName, packedImages: core.length, bytes, packBytes: Buffer.byteLength(pack) };
}

if (require.main === module) console.log(JSON.stringify(optimize(path.resolve(process.argv[2] || '.'))));
module.exports = { core, optimize };
