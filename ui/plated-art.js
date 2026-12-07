// Culinary parts are standalone geometry, so an edit can change one ingredient
// without repainting the serving underneath. Coordinates are local to each part.
function pen(g,add){
  return {
    p:(d,fill="none",stroke="none",width=1,extra={})=>add(g,"path",{d,fill,stroke,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round",...extra}),
    e:(cx,cy,rx,ry,fill,stroke="none",width=1,extra={})=>add(g,"ellipse",{cx,cy,rx,ry,fill,stroke,"stroke-width":width,...extra})
  };
}
const paintBySheet=new WeakMap();
function colors(root,add){
  if(paintBySheet.has(root))return paintBySheet.get(root);
  const prefix=root.getAttribute("aria-labelledby").split(" ")[0], defs=add(root,"defs",{}), refs={};
  const shades={
    salmon:["#ffb18a","#f27f60","#d95645"], tuna:["#dd7a83","#c44f64","#973b56"],
    rice:["#fffcef","#f3ecd6","#cfc5a9"], egg:["#fffef2","#fff9e3","#e9c397"], yolk:["#ffe476","#ffbf30","#ef831b"],
    nori:["#617363","#374f49","#233b39"], plate:["#fbf9ef","#e9eddf","#ccdbd1"], shrimp:["#ffba91","#f79871","#e36752"], avocado:["#eeec9b","#bbd878","#7da163"]
  };
  for(const [key,values] of Object.entries(shades)){
    const id=prefix+"-"+key,gradient=add(defs,"linearGradient",{id,x1:"8%",y1:"0%",x2:"80%",y2:"100%"});
    values.forEach((value,i)=>add(gradient,"stop",{offset:i*.5,"stop-color":value}));
    refs[key]="url(#"+id+")";
  }
  paintBySheet.set(root,refs);return refs;
}
const riceColor=["#fcf8e5","#eee7d0","#fffbed","#e6dfc6"];
function grain(g,add,x,y,size,angle,fill){
  const layer=add(g,"g",{transform:"translate("+x+" "+y+") rotate("+angle+") scale("+size+")"});
  pen(layer,add).p("M-3.8 0 Q-3.6 -1.6 -.7 -2.1 Q2.2 -2.7 3.6 -1.0 Q4.2 .5 2.2 1.5 Q-.9 3.1 -3.1 1.6Z",fill,"#c9ba96",.53);
}
function ricePad(g,add,c){
  const group=add(g,"g",{"data-ingredient":"sushi-rice"}),{p,e}=pen(group,add);
  e(0,26,58,8,"#7e786a","none",0,{opacity:".28"});
  p("M-60 2 Q-58 -14 -43 -20 Q-37 -24 -26 -24 Q-13 -30 -3 -26 Q10 -29 20 -25 Q39 -26 45 -20 Q56 -18 61 -7 Q67 -2 63 7 Q68 13 59 18 Q56 25 45 25 Q39 31 26 29 Q19 33 8 31 Q-1 35 -12 30 Q-25 32 -31 28 Q-46 29 -50 22 Q-64 20 -62 11 Q-67 7 -60 2Z",c.rice,"#ad9e81",1.8);
  p("M-57 14 Q-51 22 -42 23 Q-24 30 -8 26 Q13 32 35 24 Q53 25 60 15","none","#d6c8a9",2);
  for(let row=0;row<4;row++)for(let i=0;i<11;i++){
    const x=-51+i*10.1+(row%2)*3.1,y=-2+row*6+4*Math.cos(x/34)+((i+row)%3);
    if((row===3&&Math.abs(x)>44)||(row===0&&Math.abs(x)>47))continue;
    grain(group,add,x,y,.72+(i*3+row)%5*.08,-57+(19*i+31*row)%101,riceColor[(i+row*3)%4]);
  }
}
function fillet(g,add,kind,c){
  const salmon=kind==="salmon",group=add(g,"g",{"data-ingredient":kind,"data-cut":"fillet"}),{p}=pen(group,add);
  const cut=salmon?"#ad5343":"#8b4052",line=salmon?"#ffe1be":"#f3a1a8";
  p("M-73 .8 Q-79 -7 -68 -18 Q-51 -32 -16 -35 Q14 -39 46 -30 Q66 -23 75 -10 Q80 -2 73 7 L63 13 Q42 0 23 1 Q-15 2 -49 14 Q-62 19 -69 14Z",salmon?"#ce6150":"#ae455d",cut,1.8);
  p("M-74 4 Q-81 -5 -70 -16 Q-55 -30 -20 -36 Q12 -42 41 -32 Q64 -26 75 -12 Q78 -8 75 -4 Q72 0 65 5 Q48 -2 29 -4 Q-8 -5 -39 8 Q-61 18 -68 13Z",c[kind],cut,1.8);
  if(salmon){
    // Cream fat bands turn at the filet's center seam and stop at the cut edge.
    const veins=[
      "M-64 -20 Q-58 -15 -56 -10 Q-54 -6 -45 0 L-39 6",
      "M-49 -28 Q-46 -21 -43 -17 Q-39 -11 -29 -7 Q-23 -3 -20 0",
      "M-28 -33 Q-23 -24 -22 -21 Q-18 -15 -8 -13 Q0 -10 6 -5",
      "M-4 -35 Q0 -29 3 -23 Q8 -17 18 -14 Q27 -12 34 -6",
      "M19 -34 Q21 -28 27 -23 Q32 -18 43 -15 Q52 -12 56 -8",
      "M42 -28 Q45 -23 50 -20 Q58 -16 65 -14"
    ];
    const clipID="cut-"+crypto.randomUUID(),clip=add(group,"clipPath",{id:clipID});
    add(clip,"path",{d:"M-74 4 Q-81 -5 -70 -16 Q-55 -30 -20 -36 Q12 -42 41 -32 Q64 -26 75 -12 Q78 -8 75 -4 Q72 0 65 5 Q48 -2 29 -4 Q-8 -5 -39 8 Q-61 18 -68 13Z"});
    const grain=pen(add(group,"g",{"clip-path":"url(#"+clipID+")"}),add);
    veins.forEach((d,i)=>{grain.p(d,"none","#e7997b",i===0?4.1:5.0);grain.p(d,"none",line,i===0?2.4:3.3);});
    for(const [x,y] of [[-56,-18],[-36,-25],[-12,-29],[11,-27],[30,-24]]){
      grain.p("M"+x+" "+y+" q6 8 12 10 t12 6","none","#ffd1ab",.9);
    }
    p("M-67 -12 Q-48 -27 -17 -29 M4 -31 q13 -1 23 2","none","#ffd1aa",1.4);
    p("M-63 10 q7 -1 15 -4 M47 -2 q7 1 12 4","none","#fbb192",1.1);
  }else{
    for(const [x,y] of [[-55,-16],[-38,-23],[-16,-27],[6,-28],[29,-24]])p("M"+x+" "+y+" q9 3 17 11","none",line,1.6);
    p("M-61 -13 Q-45 -26 -19 -29","none","#ef9ba4",1.4);
  }
}
function prawn(g,add,c){
  const group=add(g,"g",{"data-ingredient":"shrimp"}),{p}=pen(group,add);
  p("M44 -9 Q64 -17 75 -30 Q77 -18 66 -5 Q79 -8 85 -11 Q76 4 55 8 L42 8Z","#de7057","#a45548",1.4);
  p("M-66 5 Q-65 -18 -46 -27 Q-17 -40 13 -28 Q31 -27 54 -9 Q63 -1 52 6 Q37 12 26 7 Q4 2 -11 7 Q-40 17 -60 13Z",c.shrimp,"#b06a52",1.8);
  for(const [x,y] of [[-52,-21],[-33,-28],[-13,-28],[8,-25],[28,-18]])p("M"+x+" "+y+" q13 6 12 25 q-3 4 -9 5 q6 -16 -3 -30Z","#ffeece","#db9c83",1);
}
function veg(g,add,kind,c){
  const group=add(g,"g",{"data-ingredient":kind}),{p,e}=pen(group,add);
  if(kind==="avocado"){
    for(let i=0;i<3;i++){
      const l=add(group,"g",{transform:"translate("+(-26+i*17)+" "+(i*1.6)+") rotate(-12)"}),b=pen(l,add);
      b.p("M-18 18 Q-21 -15 8 -32 Q22 -38 29 -34 Q9 -20 9 0 Q8 13 -11 24Z",c.avocado,"#728b54",1.9);
      b.p("M-15 17 Q-14 -8 7 -25","none","#e5e8a4",2);
    }
  }else for(const [x,y] of [[-23,-3],[0,1],[22,5]]){
    e(x,y,21,13,"#5e8461","#4c7056",1.5);e(x,y-1,17.7,10.7,"#d2dfae");
    for(const [h,k] of [[-6,0],[-2,-4],[4,-2],[7,2],[0,4]])e(x+h,y+k,2.3,1.2,"#f6f1ce");
  }
}
export function friedEgg(g,add,c){
  const group=add(g,"g",{"data-ingredient":"friedEgg"}),{p,e}=pen(group,add);
  p("M-53 11 C-65 8 -63 -4 -57 -9 C-66 -18 -56 -27 -44 -28 C-41 -41 -24 -43 -14 -39 C-2 -50 12 -44 19 -40 C32 -42 43 -35 47 -27 C62 -24 65 -16 61 -7 C74 1 69 14 57 18 C54 32 41 36 24 32 C13 43 0 42 -11 37 C-24 42 -40 35 -44 27 C-55 26 -60 20 -53 11Z","#c68d53","#9f6e45",1.5);
  p("M-52 12 C-62 8 -60 0 -55 -7 C-62 -16 -52 -24 -42 -24 C-38 -38 -25 -40 -13 -35 C0 -45 10 -40 20 -36 C33 -38 42 -32 44 -24 C57 -23 62 -15 57 -6 C68 2 63 12 53 15 C49 28 40 32 22 28 C10 39 -1 36 -12 32 C-25 37 -38 30 -40 22 C-52 22 -54 18 -52 12Z",c?.egg||"#fff8e4","#e3c8a1",.9);
  p("M-43 7 q-6 -11 5 -18 M-31 23 q9 6 17 2 M32 -25 q12 3 11 10 M33 22 q12 -2 15 -9","none","#eadbbd",1.8);
  for(const [x,y,s] of [[-46,-19,2],[-38,-27,1.5],[-47,14,2],[-31,28,1.6],[35,26,2],[47,18,1.5],[48,-17,2.2],[15,-32,1.5]])e(x,y,s,s*.68,"#dfc399");
  e(4,0,26,21,"#d2a462","none",0,{opacity:".36"});
  e(3,-4,25,21.5,c?.yolk||"#ffb92e","#d38d31",1.5,{"data-egg-part":"yolk"});
  p("M-12 -9 Q-8 -19 2 -19 Q8 -19 9 -16 Q8 -14 3 -14 Q-6 -14 -9 -7Z","#ffe890");
  p("M10 11 Q20 8 23 .5","none","#e99b24",1.5);
}
function boiledEgg(g,add){
  for(const [x,y,a] of [[-18,-4,-19],[17,6,19]]){
    const l=add(g,"g",{transform:"translate("+x+" "+y+") rotate("+a+")","data-ingredient":"boiledEgg"}),{p,e}=pen(l,add);
    p("M-22 10 Q-30 -5 -15 -23 Q-3 -39 10 -24 Q24 -8 21 9 Q16 27 0 25 Q-14 26 -22 10Z","#fff4db","#ae8c69",1.5);
    e(0,4,14,13,"#efa332","#d28a2c",1);e(0,4,8.5,8,"#e48f27");
  }
}
function ingredient(g,add,kind,c){
  if(kind==="salmon"||kind==="tuna")return fillet(g,add,kind,c);
  if(kind==="shrimp")return prawn(g,add,c);
  if(kind==="avocado"||kind==="cucumber")return veg(g,add,kind,c);
  if(kind==="friedEgg")return friedEgg(g,add,c);
  if(kind==="boiledEgg")return boiledEgg(g,add);
  const part=add(g,"g",{"data-ingredient":kind}),{p,e}=pen(part,add);
  if(kind==="wasabi"){
    p("M-23 12 Q-27 3 -18 -3 Q-12 -11 -8 -12 Q-3 -22 4 -25 Q10 -24 10 -12 Q20 -10 22 0 Q30 6 23 12 Q8 22 -15 19Z","#a1b976","#708751",1.6);
    p("M-15 9 q10 2 22 -12 M-5 13 q14 -4 16 -12","none","#cbd99a",2);
  }else if(kind==="ginger"){
    for(const [x,y,a] of [[-11,-7,-14],[12,-5,12],[-3,9,-9],[11,13,14]]){
      const b=pen(add(part,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),add);
      b.p("M-23 4 Q-16 -12 -3 -9 Q15 -18 23 -3 Q10 -6 7 6 Q-9 16 -23 4Z","#f2b4a3","#ca8c80",1.2);
      b.p("M-15 5 q11 -10 22 -9","none","#fbd4bf",1.5);
    }
  }else if(kind==="soy"){
    p("M-37 -3 Q-31 23 0 24 Q31 24 37 -3Z","#789189","#536e6c",1.6);
    e(0,-4,37,15,"#e8e4cf","#607f78",1.8);e(0,-4,30,10.5,"#593c32");p("M-19 -7 q9 -4 15 -3","none","#af8468",1.7);
  }else if(kind==="lime"){
    p("M-28 -17 Q-14 33 34 10 L-23 -23Z","#95b568","#648741",2);p("M-23 -16 Q-10 23 27 10 L-20 -18Z","#d8dfa0");
    for(const [x,y] of [[-10,7],[3,12],[17,12]])p("M-17 -12 L"+x+" "+y,"none","#faf1bb",1.5);
  }else if(kind==="beef"){
    for(const [x,y] of [[-10,-9],[-1,1],[7,12]]){
      const b=pen(add(part,"g",{transform:"translate("+x+" "+y+")"}),add);
      b.p("M-38 4 Q-30 -12 -6 -14 Q9 -20 33 -6 Q42 -2 33 5 Q15 13 -8 15 Q-31 17 -38 4Z","#a56555","#815045",1.6);
      b.p("M-27 5 Q-12 11 5 4 M-2 -6 q10 -3 20 2","none","#dba18e",1.8);
    }
  }else if(kind==="scallions"){
    for(const [x,y] of [[-18,1],[-5,-8],[5,6],[18,-4],[-11,12],[17,13]])e(x,y,6,3,"#c8d8a0","#608156",2.1);
  }else{
    for(const [x,y,a] of [[-16,-2,-30],[-5,6,-5],[11,-3,24],[20,7,48]]){
      const b=pen(add(part,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),add);
      b.p("M0 10 Q-18 0 -11 -9 Q-6 -18 2 -20 Q7 -11 12 -12 Q15 -2 2 10Z","#77965d","#587c53",1.4);b.p("M0 11 l0 -21","none","#b4c38a",1.2);
    }
  }
}
export function drawMealSeafood(g,add,kind){
  const c=colors(g.ownerSVGElement,add);
  ingredient(g,add,kind,c);
}
function roll(g,add,style,fillings,c){
  const {p,e}=pen(g,add),insideOut=style==="inside-out";
  p("M-40 -10 Q-42 4 -38 23 Q-35 37 -5 39 Q25 41 38 26 Q41 19 42 -6Z",insideOut?c.rice:c.nori,insideOut?"#ac9e80":"#2f4641",2);
  if(insideOut){
    for(let i=0;i<16;i++){const x=-32+(i%8)*9,y=10+(i>7?12:0)+(36-Math.abs(x))*.13;grain(g,add,x,y,.7,-37+i*11%80,riceColor[i%4]);}
  }else{
    for(const [x,y] of [[-31,8],[-19,16],[-10,12],[4,22],[16,11],[27,7]])p("M"+x+" "+y+" q1 5 -1 9 m2 -1 2 -3","none","#778a71",1.2);
  }
  e(0,-7,41,27,insideOut?c.rice:"#394f46",insideOut?"#a99c81":"#273e39",2);
  e(0,-7,insideOut?25:36.5,insideOut?16:22.5,insideOut?"#354e44":c.rice);
  for(let i=0;i<20;i++){
    const a=i*2*Math.PI/20,x=Math.cos(a)*30,y=-7+Math.sin(a)*18.5;
    grain(g,add,x,y,.69+(i%3)*.05,i*29%125-55,riceColor[i%4]);
  }
  const modules=fillings.slice(0,5);
  modules.forEach((kind,i)=>{
    const x=modules.length===1?0:Math.cos(i*2*Math.PI/modules.length)*10,y=-7+(modules.length===1?0:Math.sin(i*2*Math.PI/modules.length)*6);
    const l=add(g,"g",{transform:"translate("+x+" "+y+") scale("+(modules.length===1?1:modules.length<4?.66:.5)+")","data-ingredient":kind});
    const b=pen(l,add);
    if(kind==="salmon"||kind==="tuna"){
      b.p("M-18 -4 Q-15 -13 -5 -12 L12 -10 Q20 -6 18 3 L12 10 Q2 14 -13 9Z",c[kind],kind==="salmon"?"#c36b50":"#98505d",1);
      b.p("M-9 -9 q3 9 13 18 M2 -10 q4 8 11 12","none",kind==="salmon"?"#ffe5c4":"#fab0b0",2.3);
    }else if(kind==="shrimp"){
      b.p("M-18 -2 Q-9 -15 5 -11 Q21 -7 16 6 Q10 14 -2 10 Q9 3 4 0 Q-4 -4 -13 5Z",c.shrimp,"#bd7a5b",1);
    }else if(kind==="avocado"){
      b.p("M-16 6 Q-11 -14 9 -12 Q20 -9 14 0 Q-2 15 -16 9Z",c.avocado,"#839751",1.4);
    }else{b.p("M-14 -7 L9 -10 L15 7 L-8 11Z","#a9c48d","#62865e",1.5);b.p("M-6 -5 l7 1 m-4 6 7 -2","none","#e5e5ba",1.8);}
  });
}
function handRoll(g,add,inside,c){
  const {p,e}=pen(g,add);
  e(4,31,61,9,"#b6ab94","none",0,{opacity:".6"});
  p("M-72 32 Q-67 41 -54 39 L63 7 Q81 -4 66 -26 Q41 -52 14 -32Z",c.nori,"#30483f",2);
  p("M-64 32 Q-22 16 23 -5 M-49 29 q29 -4 60 -21","none","#819077",1.3);
  const mouth=add(g,"g",{transform:"translate(38 -14) rotate(27) scale(.76 .78)"});
  roll(mouth,add,"maki",inside,c);
}
function tray(root,add,c){
  const {p,e}=pen(root,add);
  e(322,247,248,22,"#d6cbb6","none",0,{opacity:".48"});
  p("M63 180 L106 80 Q110 72 125 71 L530 66 Q548 66 554 81 L583 209 Q588 229 564 237 L114 258 Q87 260 77 241 L61 201Z","#a9bcb1","#677e77",1.8);
  p("M63 180 L107 73 Q111 60 129 60 L531 57 Q550 57 555 72 L584 203 Q586 222 564 226 L111 248 Q89 249 78 231 L62 202 Q57 193 63 180Z",c.plate,"#728881",2.1);
  p("M80 180 L121 78 Q124 71 134 71 L526 68 Q538 68 541 80 L568 199 Q571 210 558 213 L116 233 Q102 234 94 222 L80 199 Q75 189 80 180Z","none","#8aaba1",1.65);
  p("M92 177 L132 86 Q134 81 144 80 L516 77 M115 223 L549 204","none","#fafaf0",2);
  for(let i=0;i<3;i++){p("M"+(97+i*7)+" "+(207+i*4)+" l8 -18","none","#779991",1.1);p("M"+(526+i*7)+" "+(76+i*.12)+" l6 11","none","#779991",1.1);}
}
function spots(n,style){
  const maki=style==="maki"||style==="inside-out";
  if(n===1)return [[288,161,maki?1.42:1.48,-10]];
  if(n===2)return [[365,124,maki?1.16:1.00,-8],[204,181,maki?1.20:1.10,-13]];
  const cols=n<5?2:n<10?3:4,rows=Math.ceil(n/cols);
  const width=maki?230:286,spanX=cols===2?155:width*(cols-1)/cols;
  const dx=spanX/(cols-1),dy=rows===1?0:(rows===2?66:87/(rows-1));
  const scale=maki?Math.min(1.03,dx/85,rows>2?.76:1.03):Math.min(.9,dx/143,rows>2?.72:.9);
  return Array.from({length:n},(_,i)=>{
    const r=Math.floor(i/cols),col=i%cols,rowCount=Math.min(cols,n-r*cols);
    return [280+(col-(rowCount-1)/2)*dx+(r-(rows-1)/2)*(-9),154+(r-(rows-1)/2)*dy+col*2,scale,-9+(i%3)*2];
  });
}
export function sushiSheet(v,{canvas,add}){
  const root=canvas(640,320,v);root.classList.add("dish-sheet");
  const c=colors(root,add),spec=v.plating;
  tray(root,add,c);
  const body=add(root,"g",{"data-dish-form":spec.style,"data-food-base":"sushi"});
  spots(spec.count,spec.style).forEach(([x,y,s,a],i)=>{
    const piece=add(body,"g",{transform:"translate("+x+" "+y+") rotate("+a+") scale("+s+")","data-sushi-piece":i+1});
    const contents=spec.byPiece?[spec.byPiece[i]]:spec.fillings;
    if(spec.style==="hand-roll"){handRoll(piece,add,contents,c);return;}
    if(spec.style==="maki"||spec.style==="inside-out"){
      roll(piece,add,spec.style,contents,c);return;
    }
    if(spec.style==="nigiri")ricePad(piece,add,c);
    else pen(piece,add).e(0,11,62,11,"#b2a591","none",0,{opacity:".5"});
    // Use the distinct toppings on their own pieces. If only one piece was
    // requested, share its surface between the specified fillings.
    const toppings=spec.byPiece?contents:spec.fillings.filter((_,j)=>j%spec.count===i);
    if(!toppings.length)toppings.push(spec.fillings[i%spec.fillings.length]);
    toppings.forEach((kind,k)=>{
      const surface=toppings.length===1?piece:add(piece,"g",{transform:"translate("+((k-(toppings.length-1)/2)*65/toppings.length)+" 0) scale("+Math.max(.44,1.2/toppings.length)+")"});
      ingredient(surface,add,kind,c);
    });
  });
  dishSides(root,add,v,c);return root;
}
export function hueNoodles(g,add){
  const {p,e}=pen(g,add);
  // Broth oil around (not over) the noodles, with substantial curved rice strands.
  for(let i=0;i<26;i++){
    const a=i*2.4,r=.72+(i%4)*.06,x=Math.cos(a)*119*r,y=-9+Math.sin(a)*43*r;
    e(x,y,2.5+i%3,1.15+i%2*.4,i%3?"#e28745":"#964a37");
  }
  for(let i=0;i<11;i++){
    const x=-84+(i%6)*9,y=-22+(i%5)*6,j=i%2?1:-1;
    const d="M"+x+" "+y+" q"+(11+i)+" "+(-21+i%5)+" 35 -4 t38 "+(4*j)+" q29 -15 39 0 t-25 13 q-17 3 -29 -2 t-37 7";
    p(d,"none","#ba774f",4.6);p(d,"none","#f0d7a3",3.6);p(d,"none","#fae9bd",1.35);
  }
}
export function dishSides(root,add,v,paint){
  if(!v.sides?.length)return;
  const c=paint||colors(root,add);
  const seats={
    side:[[484,175,.82],[473,104,.56],[528,151,.46],[426,213,.41],[435,159,.39],[516,221,.35]],
    left:[[119,173,.64],[144,107,.53],[101,213,.39],[177,210,.4],[168,149,.38],[198,91,.35]],
    top:[[315,150,.70],[375,161,.53],[256,160,.53],[327,112,.42],[279,125,.36],[350,184,.35]]
  };
  for(const part of v.sides){
    const bowlTop=[[354,148,.65],[281,151,.62],[302,130,.54],[379,163,.50],[319,177,.43],[272,169,.38]];
    const [x,y,s]=(part.position==="top"&&["soup","noodles"].includes(v.form)?bowlTop:seats[part.position])[part.seat],l=add(root,"g",{transform:"translate("+x+" "+y+") scale("+s+")","data-dish-side":part.kind,"data-side-position":part.position,"data-side-seat":part.seat});
    ingredient(l,add,part.kind,c);
  }
}
