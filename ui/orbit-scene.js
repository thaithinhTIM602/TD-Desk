// Orthographic textured spheres. The reusable pixel map stores spherical coordinates,
// surface lighting and the atmosphere for each visible point on a body.
const TAU = 2 * Math.PI;
const names = ["earth", "moon", "sun"];
const wrap = n => n - Math.floor(n);
const lerp = (a, b, t) => a + (b - a) * t;
const palette = { earth: [76, 138, 211], moon: [165, 161, 159], sun: [255, 118, 46] };

async function texture(name) {
  const image = new Image();
  image.src = new URL("./sky/" + name + ".webp", import.meta.url);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

class Globe {
  constructor(name, pixels, night, size) {
    this.name = name;
    this.pixels = pixels;
    this.night = night?.data;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = size;
    this.context = this.canvas.getContext("2d");
    this.frame = this.context.createImageData(size, size);
    this.samples = [];
    this.lut = new Int32Array(size * size * 3);
    this.shading = new Float32Array(size * size * 3);
    const earth = name === "earth";
    const sun = name === "sun";
    const tilt = earth ? -.27 : .15, lat = earth ? .27 : .065;
    const cs = Math.cos(tilt), sn = Math.sin(tilt), cl = Math.cos(lat), sl = Math.sin(lat);
    const light = [.78, .43, .46], radius = (size - 2) / 2;
    // All distributed maps have a power-of-two width for wrapping longitudes.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x + .5 - size / 2) / radius, ny = (size / 2 - y - .5) / radius;
        const rr = nx * nx + ny * ny;
        if (rr >= 1) continue;
        const nz = Math.sqrt(1 - rr), rx = nx * cs - ny * sn, ry = nx * sn + ny * cs;
        const poleY = Math.min(1, Math.max(-1, ry * cl + nz * sl));
        const lon = Math.atan2(rx, nz * cl - ry * sl) / TAU + .5;
        const row = Math.max(0, Math.min(pixels.height - 1, Math.floor((.5 - Math.asin(poleY) / Math.PI) * pixels.height)));
        const idx = y * size + x, k = idx * 3;
        this.samples.push(idx);
        this.lut[k] = Math.floor(lon * pixels.width);
        this.lut[k + 1] = row * pixels.width;
        this.frame.data[idx * 4 + 3] = Math.round(255 * Math.min(1, (1 - Math.sqrt(rr)) * radius + .2));
        const ndl = nx * light[0] + ny * light[1] + nz * light[2];
        const day = Math.max(0, ndl);
        const rim = Math.pow(1 - nz, earth ? 3.1 : 4.2);
        this.shading[k] = sun ? .78 + .25 * nz : (earth ? .12 : .105) + (earth ? 1.08 : 1.32) * Math.pow(day, .68);
        this.shading[k + 1] = sun ? rim * .70 : rim * (.15 + .85 * Math.max(0, ndl + .12));
        this.shading[k + 2] = earth ? Math.max(0, Math.min(1, (.17 - ndl) * 2.3)) : 0;
      }
    }
    this.samples = Int32Array.from(this.samples);
    this.prev = -1;
  }
  paint(longitude) {
    const w = this.pixels.width;
    const offset = Math.floor(wrap(longitude) * w);
    if (this.prev === offset) return this.canvas;
    this.prev = offset;
    const source = this.pixels.data, dest = this.frame.data;
    const earth = this.name === "earth", sun = this.name === "sun";
    const rimColor = sun ? [81, 103, 76] : earth ? [75, 166, 253] : [78, 73, 66];
    for (const i of this.samples) {
      const k = i * 3, d = i * 4;
      const t = (this.lut[k + 1] + ((this.lut[k] + offset) & (w - 1))) * 4;
      const light = this.shading[k], rim = this.shading[k + 1];
      const night = this.shading[k + 2];
      dest[d] = source[t] * light + rim * rimColor[0] + (earth ? this.night[t] * night * .87 : 0);
      dest[d+1] = source[t+1] * light + rim * rimColor[1] + (earth ? this.night[t+1] * night * .72 : sun ? 13 : 0);
      dest[d+2] = source[t+2] * light + rim * rimColor[2] + (earth ? this.night[t+2] * night * .58 : sun ? 9 : 0);
    }
    this.context.putImageData(this.frame, 0, 0);
    return this.canvas;
  }
}

function orbitPoints(angle, radius) {
  const x = Math.cos(angle) * radius, depth = Math.sin(angle);
  return [x, radius * depth * .32 - x * .17, depth];
}

function coordinates(body, t, w, h) {
  const home = h > 242;
  const radius = Math.min(w * .237, h * (home ? .35 : .43));
  const x = w * .51, y = h * (home ? .49 : .46);
  const phase = t * .094 + 2.56;
  const earth = [x, y, radius, 1];
  const offset = orbitPoints(phase, radius * 1.63);
  const moon = [x + offset[0], y + offset[1], radius * (.228 + offset[2] * .026), 1 + offset[2]];
  const sun = [w * .84, h * .21, radius * .186, -2];
  if (body === "moon") {
    earth.splice(0, 4, x - radius * 1.31, y + radius * .43, radius * .45, -1);
    moon.splice(0, 4, x + radius * .16, y, radius * .96, 2);
  } else if (body === "sun") {
    sun.splice(0, 4, x + radius * .13, y, radius * .93, 0);
    const ex = x - radius * 1.36 + Math.sin(t * .08) * radius * .10;
    earth.splice(0, 4, ex, y + radius * .47, radius * .32, 1);
    moon.splice(0, 4, ex + Math.cos(phase) * radius * .60, earth[1] + Math.sin(phase) * radius * .19, radius * .12, 1 + Math.sin(phase));
  }
  return [earth, moon, sun];
}

function halo(ctx, x, y, radius, stops) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
}

export async function mountSky(host) {
  const canvas = host.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const compact = host.dataset.budget === "compact";
  const frameStep = compact ? 55 : 41;
  const buttons = [...host.querySelectorAll("[data-body]")];
  const motion = host.querySelector(".motion-button");
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  let preference = null;
  try { preference = localStorage.getItem("td-orbit-motion"); } catch {}
  let running = preference ? preference === "play" : !media.matches;
  let focus = host.dataset.sky, active = true, drag = null, pointer = [0,0], aim = [0,0];
  let w=1, h=1, frameId=0, lastFrame=null, lastTexture=-1, elapsed=0, longitude=0, previousPose=null, blend=1;
  let views = null, smallViews = null, previousChoice = focus;
  const back = document.createElement("canvas");
  const bctx = back.getContext("2d");
  const layers = {};
  let seed = 47371;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const stars = Array.from({length:109}, () => [random(),random(),random(),random()]);

  function backdrop() {
    back.width=canvas.width;back.height=canvas.height;
    bctx.setTransform(back.width / w,0,0,back.height / h,0,0);
    halo(bctx,w*.57,h*.48, Math.min(w*.63,h*.80),[[0,"rgba(142,79,51,.19)"],[.54,"rgba(95,51,44,.12)"],[1,"rgba(75,45,50,0)"]]);
    for (const [x,y,mag,tint] of stars) {
      const px=x*w, py=y*h, r=.38+mag*mag*.84;
      bctx.fillStyle=tint>.72 ? "rgba(253,212,168,"+(.25+.48*mag)+")" : "rgba(184,202,222,"+(.25+.46*mag)+")";
      bctx.beginPath(); bctx.arc(px,py,r,0,TAU); bctx.fill();
      if(mag>.968){bctx.lineWidth=.64;bctx.strokeStyle=bctx.fillStyle;bctx.beginPath();bctx.moveTo(px-3.2,py);bctx.lineTo(px+3.2,py);bctx.moveTo(px,py-3.2);bctx.lineTo(px,py+3.2);bctx.stroke();}
    }
  }
  function rail(x,y,rx,ry,rotation,opacity) {
    ctx.strokeStyle="rgba(222,187,145,"+opacity+")";ctx.lineWidth=.8;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotation,0,TAU);ctx.stroke();
  }
  function paint(time=0,force=false) {
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.clearRect(0,0,w,h);ctx.drawImage(back,0,0,w,h);
    if (!views) return;
    ctx.save();ctx.translate(pointer[0]*4,pointer[1]*3);
    const target=coordinates(focus,elapsed,w,h);
    const eased = 1-Math.pow(1-blend,3);
    const pose=target.map((p,i)=>p.map((v,j)=>previousPose?lerp(previousPose[i][j],v,eased):v));
    layers.pose=pose;
    const main=pose[names.indexOf(focus)], earth=pose[0];
    const r=Math.min(w*.237,h*(h>242?.35:.43));
    rail(w*.52,h*.48,r*2.35,r*.72,-.22,.145);
    rail(w*.53,h*.45,r*2.65,r*1.13,-.32,.084);
    rail(earth[0],earth[1],Math.max(earth[2]*1.64,r*.58),Math.max(earth[2]*.51,r*.18),-.17,.29);
    const sun=pose[2], sr=sun[2];
    halo(ctx,sun[0],sun[1],sr*3.45,[[0,"rgba(255,169,61,.67)"],[.28,"rgba(255,133,46,.45)"],[.50,"rgba(232,84,24,.16)"],[1,"rgba(211,58,29,0)"]]);
    if(focus!=="sun") halo(ctx,main[0]+main[2]*.42,main[1]-main[2]*.28,main[2]*1.42,[[0,"rgba(118,147,174,.17)"],[.74,"rgba(81,112,156,.08)"],[1,"rgba(46,87,132,0)"]]);
    const thumbnails=w<=150 && h<=75 && smallViews;
    const sprites=thumbnails || views;
    const update=force||time-lastTexture>=(thumbnails ? 330 : compact ? 185 : 100)||lastTexture<0;
    const offsets=[(compact ? -.225 : .027)+elapsed*.0105+longitude,.015+elapsed*.004+longitude,.13+elapsed*.006+longitude];
    for(const i of [0,1,2].sort((a,b)=>pose[a][3]-pose[b][3])){
      const [x,y,size]=pose[i], name=names[i];
      if (update || !layers[name]) layers[name]=sprites[i].paint(offsets[i]);
      if(name==="sun"){
        halo(ctx,x,y,size*1.21,[[0,"rgba(255,209,108,.29)"],[.82,"rgba(255,164,66,.38)"],[.91,"rgba(255,133,61,.15)"],[1,"rgba(255,110,52,0)"]]);
      }
      ctx.drawImage(layers[name],x-size,y-size,size*2,size*2);
      if(name==="earth"){
        ctx.beginPath();ctx.arc(x,y,size*.991,-1.48,.5);ctx.strokeStyle="rgba(180,217,251,.57)";ctx.lineWidth=Math.max(.55,size*.009);ctx.stroke();
      }
    }
    if (update) lastTexture=time;
    ctx.restore();
    host.dataset.ready="true";
  }
  function resize(){
    const box=canvas.getBoundingClientRect();
    if(!box.width||!box.height)return;
    w=box.width;h=box.height;
    const scale=Math.min(devicePixelRatio||1,1.5);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    previousPose=null;blend=1;backdrop();paint(performance.now(),true);
  }
  function tick(time){
    frameId=0;
    if(!active||document.hidden||!running||!views||host.dataset.busy==="true")return;
    if(lastFrame===null)lastFrame=time-frameStep;
    if(time-lastFrame>=frameStep){
      const dt=Math.min(.085,(time-lastFrame)/1000);
      lastFrame=time;elapsed+=dt;blend=Math.min(1,blend+dt*1.45);
      pointer[0]=lerp(pointer[0],aim[0],.12);pointer[1]=lerp(pointer[1],aim[1],.12);
      paint(time);
    }
    frameId=requestAnimationFrame(tick);
  }
  function sync(){
    const label=running?"Pause orbital motion":"Play orbital motion";
    motion.setAttribute("aria-label",label);motion.title=label;
    motion.dataset.playing=String(running);
    host.dataset.motion=running?"playing":"paused";
    if(frameId)cancelAnimationFrame(frameId);
    frameId=0;lastFrame=null;
    if(running&&active&&!document.hidden&&views&&host.dataset.busy!=="true")frameId=requestAnimationFrame(tick);
  }
  function choose(name){
    if(name===focus)return;
    previousChoice=focus;previousPose=layers.pose||coordinates(previousChoice,elapsed,w,h);
    focus=name;blend=running?0:1;
    host.dataset.focus=focus;
    for(const btn of buttons)btn.setAttribute("aria-pressed",String(btn.dataset.body===focus));
    paint(performance.now(),true);
  }
  const modes = host.hasAttribute("data-mode-orbit");
  if (modes) host.addEventListener("orbitfocus", e => { if(names.includes(e.detail)) choose(e.detail); });
  else for(const btn of buttons)btn.addEventListener("click",()=>choose(btn.dataset.body));
  motion.addEventListener("click",()=>{
    running=!running;preference=running?"play":"pause";
    try{localStorage.setItem("td-orbit-motion",preference)}catch{}
    if(!running){blend=1;paint(performance.now(),true)}sync();
  });
  media.addEventListener("change",()=>{if(!preference){running=!media.matches;sync()}});
  window.addEventListener("storage",e=>{
    if(e.key!=="td-orbit-motion")return;
    preference=e.newValue;running=preference?preference==="play":!media.matches;sync();
  });
  canvas.addEventListener("pointerdown",e=>{
    const box=canvas.getBoundingClientRect();
    if(Math.abs(box.width-w)>.1 || Math.abs(box.height-h)>.1) resize();
    drag={id:e.pointerId,x:e.clientX,startX:e.clientX,startY:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
    if(drag?.id===e.pointerId){longitude-=(e.clientX-drag.x)/Math.max(w*.9,200);drag.x=e.clientX;paint(performance.now(),true);return}
    if(!running||e.pointerType==="touch")return;
    const box=canvas.getBoundingClientRect();aim=[(e.clientX-box.left)/w-.5,(e.clientY-box.top)/h-.5];
  });
  const end=()=>{drag=null;aim=[0,0]};
  canvas.addEventListener("pointercancel",end);canvas.addEventListener("pointerup", e => {
    if (modes && drag?.id === e.pointerId) {
      const dx=e.clientX-drag.startX, dy=e.clientY-drag.startY;
      let next;
      if (Math.abs(dx)>Math.max(26,Math.min(58,w*.18)) && Math.abs(dx)>Math.abs(dy)*1.3) {
        const order=["sun","earth","moon"];
        next=order[(order.indexOf(focus)+(dx<0?1:2))%3];
      } else if (Math.hypot(dx,dy)<8) {
        const box=canvas.getBoundingClientRect(), x=e.clientX-box.left-pointer[0]*4, y=e.clientY-box.top-pointer[1]*3;
        const pose=layers.pose||coordinates(focus,elapsed,w,h);
        const hit=[0,1,2].sort((a,b)=>pose[b][3]-pose[a][3]).find(i=>Math.hypot(x-pose[i][0],y-pose[i][1])<=Math.max(7,pose[i][2]));
        if(hit!==undefined)next=names[hit];
      }
      if(next)host.dispatchEvent(new CustomEvent("planetpick",{detail:next}));
    }
    end();
  });
  canvas.addEventListener("pointerleave",()=>{aim=[0,0]});
  new IntersectionObserver(entries=>{active=entries[0].isIntersecting;sync()}).observe(host);
  new ResizeObserver(resize).observe(canvas);
  host.addEventListener("orbitactivity",sync);
  document.addEventListener("visibilitychange",sync);
  host.dataset.focus=focus;sync();resize();
  try{
    const [e,m,s,n]=await Promise.all(["earth","moon","sun","lights"].map(texture));
    // Fixed-size buffers keep per-frame work independent of Retina display resolution.
    const resolution=compact ? 216 : host.closest(".home-mast") ? 364 : 256;
    views=[new Globe("earth",e,n,resolution),new Globe("moon",m,null,resolution),new Globe("sun",s,null,resolution)];
    if(modes) smallViews=[new Globe("earth",e,n,64),new Globe("moon",m,null,64),new Globe("sun",s,null,64)];
    resize();sync();
  }catch{host.classList.add("sky-unavailable");if(modes)motion.hidden=true;else host.querySelector(".sky-controls").hidden=true}
}
