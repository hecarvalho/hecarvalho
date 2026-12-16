import { readFileSync, writeFileSync } from "node:fs";

// Turns Platane/snk's generated calendar into a classic growing snake.
// Each occupied day (not each individual commit) adds one body segment.
export function growSnake(source) {
  const palette = source.match(/:root\{[^}]+\}/)?.[0];
  const svgOpen = source.match(/^<svg\b[^>]*>/)?.[0];
  if (!palette || !svgOpen) throw new Error("Unrecognized contribution SVG format");

  const cells = [...source.matchAll(/<rect class="c(?: (c[\da-z]+))?" x="(\d+)" y="(\d+)"[^>]*\/>/g)]
    .map(([, id, x, y]) => ({
      id, x: Number(x), y: Number(y),
      color: id ? source.match(new RegExp("\\.c\\." + id + "\\{fill:var\\(--(c[1-4])\\)"))?.[1] : null,
    }));
  if (cells.length < 300 || cells.some(c => c.id && !c.color)) {
    throw new Error("Unexpected contribution grid; not publishing a broken animation");
  }
  const active = cells.filter(c => c.color);
  const minX = Math.min(...cells.map(c => c.x)) - 2;
  const maxX = Math.max(...cells.map(c => c.x)) - 2;
  const minY = Math.min(...cells.map(c => c.y)) - 2;
  const maxY = Math.max(...cells.map(c => c.y)) - 2;
  const size = 16;
  const startX = active.length ? Math.min(...active.map(c => c.x)) - 2 : minX;
  const stopX = active.length ? Math.max(...active.map(c => c.x)) - 2 : maxX;
  const startLength = 4;
  // Begin above the calendar; the first segment enters it on the next step.
  const route = [];
  const tailDirection = startX + size * (startLength - 1) <= maxX ? 1 : -1;
  for (let j = startLength - 1; j >= 0; j--) route.push([startX + tailDirection*size*j, minY-size]);
  for (let x = startX, column = 0; x <= stopX; x += size, column++) {
    for (let y = column % 2 === 0 ? minY : maxY;
         column % 2 === 0 ? y <= maxY : y >= minY;
         y += column % 2 === 0 ? size : -size) route.push([x,y]);
  }
  const occupied = new Map(active.map(c => [`${c.x-2},${c.y-2}`, c]));
  const frames = route.slice(startLength - 1);
  const duration = Math.max(7000, frames.length * 85 + 1200);
  const end = 100 * (duration - 1000) / duration;
  const percent = i => (i / Math.max(1, frames.length-1) * end).toFixed(4);
  const meals = new Map();
  const lengths = [];
  let length = startLength;
  for (let i=0; i<frames.length; i++) {
    const cell = occupied.get(frames[i].join(","));
    if (cell) { meals.set(cell.id,i); length++; }
    lengths.push(length);
  }
  if (meals.size !== active.length) throw new Error("Snake did not reach every contribution");
  // Verify the head and tail occupy distinct cells at every step.
  for (let i=0;i<frames.length;i++) {
    const head = startLength - 1 + i;
    const body = route.slice(head-lengths[i]+1,head+1).map(p=>p.join(","));
    if (body.length !== lengths[i] || new Set(body).size !== body.length) {
      throw new Error("Snake collided with itself");
    }
  }

  const css = [palette, `.c{fill:var(--ce);stroke:var(--cb);stroke-width:1px;width:12px;height:12px}`,
    `.r{animation-duration:${duration}ms;animation-timing-function:linear;animation-iteration-count:infinite}`,
    `.snake{animation:snake-fade ${duration}ms linear infinite}`,
    `@keyframes snake-fade{0%,${end.toFixed(4)}%{opacity:1}100%{opacity:0}}`,
    `.body{fill:var(--cs);animation-duration:${duration}ms;animation-timing-function:linear;animation-iteration-count:infinite}`];
  const grid = cells.map(c => {
    if (c.color) {
      const t = Number(percent(meals.get(c.id)));
      css.push(`.meal-${c.id}{fill:var(--${c.color});animation-name:meal-${c.id};animation-duration:${duration}ms;animation-iteration-count:infinite;animation-timing-function:step-end}`,
        `@keyframes meal-${c.id}{0%{fill:var(--${c.color})}${t}%{fill:var(--ce)}100%{fill:var(--ce)}}`);
    }
    return `<rect class="c${c.color ? " meal-"+c.id : ""}" x="${c.x}" y="${c.y}" rx="2" ry="2"/>`;
  });
  // Draw the tail first. New segments appear exactly at the previous tail position.
  const body = [];
  for(let segment=length-1;segment>=0;segment--){
    const first=lengths.findIndex(n=>n>segment);
    const positions=frames.slice(first).map((_,j)=>route[startLength-1+first+j-segment]);
    const points=[];
    const add=(t,p,opacity)=>points.push(`${t}%{transform:translate(${p[0]}px,${p[1]}px);opacity:${opacity}}`);
    if(first>0){
      add(0,positions[0],0);
      add(Math.max(0,Number(percent(first))-0.0001).toFixed(4),positions[0],0);
    }
    // Collinear runs need only endpoints; transforms interpolate between them.
    for(let j=0;j<positions.length;j++){
      const p=positions[j], a=positions[j-1], b=positions[j+1];
      if(!a || !b || p[0]-a[0]!==b[0]-p[0] || p[1]-a[1]!==b[1]-p[1])
        add(percent(first+j),p,1);
    }
    add(100,positions.at(-1),1);
    css.push(`@keyframes grow-${segment}{${points.join("")}}`);
    const w=segment===0?14.4:13.5, offset=(size-w)/2;
    body.push(`<rect class="body" style="animation-name:grow-${segment};opacity:${first===0?1:0};transform:translate(${positions[0][0]}px,${positions[0][1]}px)" x="${offset}" y="${offset}" width="${w}" height="${w}" rx="4"/>`);
  }
  // Keep a consumption progress bar below the grid.
  const barWidth=maxX-minX+size;
  const pKeys=active.length ? [...meals.values()].map((i,j)=>`${percent(i)}%{transform:scaleX(${(j+1)/active.length})}`).join("") : "";
  css.push(`.progress{fill:var(--cs);transform-origin:${minX}px 0;transform:scaleX(0);animation:progress ${duration}ms step-end infinite}@keyframes progress{0%{transform:scaleX(0)}${pKeys}100%{transform:scaleX(${active.length?1:0})}}`);
  const result=svgOpen + `<desc>Contribution calendar generated with Platane/snk; growing snake traverses each occupied day once. ${active.length} occupied days.</desc><style>${css.join("")}</style>`
    + grid.join("") + `<rect x="${minX}" y="144" width="${barWidth}" height="12" rx="3" fill="var(--ce)"/><rect class="progress" x="${minX}" y="144" width="${barWidth}" height="12" rx="3"/><g class="snake">${body.join("")}</g></svg>`;
  return {svg:result, activeDays:active.length, finalLength:length, frames:frames.length};
}

const filenames=process.argv.slice(2);
if(filenames.length!==2) throw new Error("Expected light and dark SVG paths");
const outputs=filenames.map(file=>({file,...growSnake(readFileSync(file,"utf8"))}));
for(const {file,svg,activeDays,finalLength,frames} of outputs){
  writeFileSync(file,svg);
  console.log(`${file}: ${activeDays} occupied days, final length ${finalLength}, ${frames} frames`);
}
