import { archiveLinked, hasRuinBlueprint, hasRuinDownlink, RUIN } from '../gameplay/AuthoredRuin.js';

const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, content) {
  const node = document.createElementNS(ns, tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  if (content) node.textContent = content;
  return node;
}
function html(tag, content) {
  const node = document.createElement(tag);
  node.textContent=content;
  return node;
}
export function authoredRuinRow(state) {
  const row=html('section','');
  row.className='item ruin-map';
  row.dataset.testid='signal-shelter-map';
  const x = m => 17 + 10*m, y = m => 15 + 6*m;
  const linked=archiveLinked(state), recovered=hasRuinDownlink(state);
  const map=svg('svg',{ viewBox:'0 0 330 169',role:'img','aria-label':'Local map: From the Wind Mast go southwest to the east gate. Walk west, then south to the records. Continue south through the fallback exit.' + (linked ? ' The hidden downlink is east of that exit.' : '') });
  // Offset world coordinate Z so the tighter local map can fit on a touch screen.
  const py=m=>y(m-12);
  const points=arr=>arr.map(p=>`${x(p.x)},${py(p.z)}`).join(' ');
  map.append(svg('rect',{width:330,height:169,rx:8,fill:'#131d27'}));
  for (const room of RUIN.rooms) map.append(svg('rect',{x:x(room.minX),y:py(room.minZ),width:(room.maxX-room.minX)*10,height:(room.maxZ-room.minZ)*6,fill:'#233342'}));
  map.append(svg('polyline',{points:points([RUIN.mast,RUIN.entrance]),fill:'none',stroke:'#ffd78f','stroke-width':2,'stroke-dasharray':'5 4'}));
  map.append(svg('polyline',{points:points([RUIN.entrance,RUIN.vestibule,RUIN.terminal]),fill:'none',stroke:'#ffd78f','stroke-width':2}));
  map.append(svg('polyline',{points:points([RUIN.terminal,RUIN.fallback]),fill:'none',stroke:'#a5e8d3','stroke-width':2}));
  for (const [a,b,c,d] of RUIN.walls) map.append(svg('line',{x1:x(a),y1:py(b),x2:x(c),y2:py(d),stroke:'#95abbc','stroke-width':2.5}));
  const label=(point,name,fill,tx,ty)=>{
    map.append(svg('circle',{cx:x(point.x),cy:py(point.z),r:4,fill}));
    map.append(svg('text',{x:tx,y:ty,fill,'font-size':13,'font-weight':650},name));
  };
  label(RUIN.mast,'Wind Mast','#eef6ff',229,29);
  label(RUIN.entrance,'East gate','#ffd78f',172,83);
  label(RUIN.terminal,'Records bay','#ffd78f',173,117);
  label(RUIN.fallback,'South exit','#a5e8d3',16,143);
  label(RUIN.archive.targets.maintenance,'Recorder','#aec8ec',167,100);
  if (linked) {
    const markerPoint=RUIN.archive.targets.downlink;
    map.append(svg('polyline',{points:points([RUIN.fallback,markerPoint]),fill:'none',stroke:'#dce5ff','stroke-width':2,'stroke-dasharray':'3 3'}));
    label(markerPoint,recovered?'Downlink recovered':'Hidden downlink','#dce5ff',141,155);
  }
  map.append(svg('text',{x:22,y:29,fill:'#eef6ff','font-size':13,'font-weight':650},'N ↑'));
  if (state.x>=0&&state.x<=29&&state.z>=12&&state.z<=34) {
    const marker=svg('circle',{cx:x(state.x),cy:py(state.z),r:4.5,fill:'#8bd3ff',stroke:'#131d27','stroke-width':2});
    marker.append(svg('title',{},'Your position'));map.append(marker);
  }
  const title=html('b','Signal Shelter');
  title.className='ruin-map-title';
  row.append(title, html('p', 'Landing Basin · Optional Wind Mast detour'),map,
    html('p','From the mast, head southwest to the amber east gate. Follow the amber strips to the records. Green strips lead out through the open south exit.'),
    html('p', hasRuinBlueprint(state) ? 'Recovered: Field Oxygen Capsule blueprint.' : 'Reward: Field Oxygen Capsule blueprint.'));
  const journal=html('section','');
  journal.className='ruin-archive';
  journal.dataset.testid='signal-archive';
  const evidence=html('ul','');
  for (const target of [RUIN.archive.targets.maintenance,RUIN.archive.targets.pressure]) {
    const line=html('li','');
    line.dataset.testid=`signal-evidence-${target.id}`;
    const detail=html('span',state.evidence?.includes(target.id)?target.text:'Not yet recovered.');
    detail.style.display='block';
    line.append(html('strong',target.title),detail);
    evidence.append(line);
  }
  journal.append(html('h3',RUIN.archive.title),evidence);
  if (linked) {
    const note=html('p',recovered?RUIN.archive.epilogue:RUIN.archive.reveal);
    note.dataset.testid=recovered?'signal-downlink-recovered':'signal-downlink-hint';
    journal.append(note);
  }
  row.append(journal);
  return row;
}
