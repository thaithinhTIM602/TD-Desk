import {objectPaths} from "./object-atlas.js";

const ink="#354853", wood="#b78157", metal="#a6bdbe";
function workshop(parent,add){
  let group=parent;
  return {
    part(name){group=add(parent,"g",{"data-part":name});},
    line(d,stroke=ink,w=1.5){return add(group,"path",{d,fill:"none",stroke,"stroke-width":w,"stroke-linejoin":"round","stroke-linecap":"round"});},
    panel(d,fill,stroke=ink,w=1.1){return add(group,"path",{d,fill,stroke,"stroke-width":w,"stroke-linejoin":"round"});},
    ring(cx,cy,r,fill,stroke,w){return add(group,"circle",{cx,cy,r,fill,stroke,"stroke-width":w});}
  };
}
function bicycle(p,color){
  p.part("wheels");
  for(const x of [23,78]){
    p.ring(x,52,18.8,"#f9f3e5",ink,2.3);p.ring(x,52,17.1,"none","#b9b4a4",.65);
    for(let i=0;i<14;i++){
      const t=i*Math.PI/7;
      p.line("M"+x+" 52 L"+(x+16.8*Math.cos(t)).toFixed(2)+" "+(52+16.8*Math.sin(t)).toFixed(2),"#9daba8",.47);
    }
    p.ring(x,52,1.7,metal,ink,.5);
  }
  p.part("frame");p.line("M23 52 L39 28 L49 53 Z M39 28 L66 24 L49 53 M68 29 L78 52",ink,3.4);
  p.line("M23 52 L39 28 L49 53 Z M39 28 L66 24 L49 53 M68 29 L78 52",color||"#328879",2.1);
  p.part("handlebar");p.line("M68 29 L64 17 L71 16 Q77 16 74 21 L72 22",ink,2.1);
  p.line("M71 18 Q78 30 70 38","#81928e",.65);
  p.part("saddle");p.line("M39 28 L36 19",ink,1.8);p.panel("M29 18 Q29 16 34 17 L43 18 Q46 20 40 21 L32 21 Q28 20 29 18Z","#956241");
  p.part("drivetrain");p.line("M23 50 L49 49 A4 4 0 1 1 49 57 L23 54 A2 2 0 1 1 23 50Z","#536467",.85);
  p.ring(49,53,3.9,"#c7cec2",ink,1);p.line("M45 49 L53 58 L57 58",ink,1.3);
}
function eyewear(p,color){
  const frame=color||"#87573b";
  p.part("temples");p.line("M9 34 L35 19 Q39 17 42 21 M89 34 L67 17 Q62 14 60 20",frame,2.75);
  p.line("M9 34 L32 22 M89 34 L69 20","#ceac80",.65);
  p.part("lenses");
  for(const x of [10,55]){
    const lens="M"+x+" 34 c4 -6 24 -7 33 -2 q4 5 0 19 q-3 11 -18 10 q-11 0 -14 -10 q-3 -9 -1 -17Z";
    p.panel(lens,"#d7e7e1",frame,2.8);
    p.line("M"+(x+6)+" 44 q1 -7 7 -8 m-4 13 11 -12","#fffcf0",1.25);
  }
  p.part("bridge");p.line("M44 37 Q49 31 55 37",frame,2.8);
  p.line("M7 34 L10 35 M88 35 L92 33",frame,3.5);
}
function desk(p,color,drawers=true){
  const top=color||"#d9ad7e";
  p.part("legs");
  for(const [x,y] of [[22,27],[79,29],[12,39],[72,44]]){
    p.panel("M"+x+" "+y+" l3 .45 -.6 28 -2 .5Z","#996e4e");
  }
  if(drawers){
    p.part("drawers");p.panel("M58 34 L84 30 L84 51 L61 58 L57 54Z","#ac7955");
  p.panel("M61 39 L81 34 V41 L61 47Z",wood);p.panel("M61 48 L81 42 V49 L61 55Z",wood);
  p.line("M69 40 l6 -2 M69 48 l6 -2",ink,1.1);
  }
  p.part("desktop");p.panel("M6 33 L31 19 L94 26 L72 43Z",top);p.panel("M6 33 L72 43 L72 47 L6 37Z","#be936e");p.panel("M72 43 L94 26 V30 L72 47Z","#9f7554");
  p.line("M24 31 q13 -4 26 -2 m-8 5 22 3","#ba8a63",.55);
}
function chair(p,color){
  const upholstery=color||"#7e9e91";
  p.part("chair-legs");for(const [x,y,dx] of [[32,38,-1],[62,41,2],[66,49,2],[34,56,-2]]){
    p.panel("M"+x+" "+y+" l3 -.5 "+dx+" 16 -2.5 .8Z",wood);
  }
  p.part("backrest");p.line("M33 47 L28 16 M64 42 L60 9",wood,3.3);
  p.panel("M27 14 L60 8 L62 24 L30 32Z",upholstery);p.line("M32 26 l25 -6","#d7e2cc",.85);
  p.part("seat");p.panel("M30 46 L58 38 L77 45 L46 56Z",upholstery);
  p.panel("M30 46 L46 56 L77 45 V48 L46 60 L30 50Z","#aa805b");
  p.panel("M44 57 l3 1 -1 17 -2 0Z",wood);p.panel("M74 47 l3 -.7 2 17 -2.4 1Z",wood);
}
const featured={bike:bicycle,obj_eyeglasses:eyewear,obj_chair:chair,obj_desk:desk,tabletop:(p,color)=>desk(p,color,false)};
export function objectGlyph(g,add,kind,tint){
  if(Object.hasOwn(featured,kind)){featured[kind](workshop(g,add),tint);return true;}
  const paths=objectPaths[kind];if(!paths)return false;
  const group=add(g,"g",{transform:"translate(11 0) scale(.30)","data-part":"outline"});
  for(const [d,opacity] of paths)add(group,"path",{d,fill:tint||"#365e69",opacity});
  return true;
}
