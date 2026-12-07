import {bodyColor,pigments} from "./animal-scenes.js";

const ink="#45382f",ivory="#faf1db",dark="#493c38";
const toolsFor=(g,add)=>{
  const path=(d,fill,stroke=ink,width=1.8)=>add(g,"path",{d,fill,stroke,"stroke-width":width,"stroke-linejoin":"round","stroke-linecap":"round"});
  const ellipse=(x,y,rx,ry,fill,stroke="none",width=1.8)=>add(g,"ellipse",{cx:x,cy:y,rx,ry,fill,stroke,"stroke-width":width});
  const line=(d,color=ink,width=1.8)=>path(d,"none",color,width);
  const eye=(x,y)=>{ellipse(x,y,2.4,2.8,ink);ellipse(x+.6,y-.9,.7,.8,"#fff5df");};
  return {path,ellipse,line,eye};
};
const coats={cub:"#dca660",lion:"#dca351",lioness:"#d9a763",tiger:"#e19b52",leopard:"#ddaf64",cheetah:"#d7b57c",cat:"#b7a596",dog:"#bd8b64",fox:"#ca794c",wolf:"#9ba4a3",bear:"#997253",panda:ivory,rabbit:"#b79b84",elephant:"#a0afb4",giraffe:"#e2b96e",horse:"#aa7860",zebra:"#f2e9d9",deer:"#b58860",cow:"#f4ecdc",pig:"#e2a69a",sheep:"#e4d6ba",goat:"#c6ad8c",bird:"#84989c",owl:"#ae8e6b",duck:"#829484",penguin:"#46515a",fish:"#d99252",shark:"#849aa7",whale:"#7295a1",dolphin:"#83a3b0",turtle:"#819877",snake:"#88a475",frog:"#91a96d",butterfly:"#d88c55",octopus:"#c18588"};
function feline(brush,kind,coat){
  const {path,ellipse,line,eye}=brush;
  // Rear limbs, then tail, silhouette and near limbs. The lion's tuft and
  // irregular mane have their own outlines so they read even at small sizes.
  path("M67 74 Q76 79 74 92 L62 112 Q67 116 61 118 L49 118 Q46 116 49 110 L58 92 54 79Z","#a88a64");
  path("M116 69 L124 75 126 104 130 113 Q138 118 131 119 L119 119 113 104 108 86Z","#ad8e68");
  path("M52 76 Q28 88 20 65 Q16 55 15 47", "none",ink,5.8);
  line("M52 76 Q28 88 20 65 Q16 55 15 47",coat,3.4);
  if(kind==="lion"||kind==="lioness")path("M17 51 Q6 47 10 36 Q17 41 18 34 Q23 46 17 51Z","#916044");
  path("M44 73 Q44 59 60 55 C73 49 88 56 104 51 Q117 48 125 39 L143 52 135 77 Q132 85 127 87 L126 109 Q137 113 132 118 L117 118 114 105 113 85 Q96 91 77 84 Q71 89 58 104 L54 112 Q62 112 60 119 L44 119 Q41 117 44 111 L51 91 Q44 84 44 73Z",coat);
  if(kind==="tiger"){
    for(const [x,y] of [[61,56],[74,53],[89,54],[102,52]])path("M"+x+" "+y+" q5 0 8 0 l-4 15 -2 -8Z",dark,"none");
    path("M120 69 q7 -5 11 -5 l-4 8 -8 3Z",dark,"none");
  }
  if(kind==="leopard"||kind==="cheetah"){
    for(const [x,y] of [[57,66],[68,59],[72,72],[81,65],[90,75],[94,59],[101,68],[112,60],[54,77],[112,80]])ellipse(x,y,2.7,2.1,kind==="leopard"?coat:dark,kind==="leopard"?dark:"none",1.7);
  }
  if(kind==="lion"){
    path("M114 39 L111 29 119 31 Q124 20 134 20 L138 14 144 20 Q158 16 164 27 L171 28 169 36 Q179 45 173 56 L174 66 167 65 163 80 156 76 149 88 144 81 136 94 132 81 122 85 121 75 110 76 113 64 106 61 112 52 107 48Z","#a96941");
    path("M119 42 Q114 56 123 66 M131 69 Q129 76 133 81 M140 73 L140 80 M158 66 L155 73","none","#895334",2);
  }
  if(kind==="cat"){
    path("M126 43 L124 26 140 35 Q146 31 151 33 L160 24 161 46",coat);
  }else{
    ellipse(130,34,7.5,8.5,coat,ink);ellipse(131,34,4,4.4,"#b47d61");ellipse(152,31,6,6.8,coat,ink);
  }
  path("M128 44 Q130 33 142 33 Q155 32 160 43 L165 48 171 51 Q173 58 166 62 Q160 68 151 65 L145 70 Q132 65 128 53Z",coat);
  path("M149 56 Q155 52 163 52 L169 52 Q171 60 163 63 Q153 66 149 60Z",ivory,"none");
  path("M162 52 Q165 50 169 51 L167 55 Q163 55 162 52Z",ink,ink,1);
  eye(154,44);line("M149 41 Q153 39 156 41",ink,1.4);line("M166 56 Q165 61 159 60",ink,1.3);
  if(kind==="cheetah")line("M154 47 Q153 52 159 56",ink,2);
  if(kind==="tiger"){path("M136 38 l7 -3 -3 8Z",dark,"none");line("M132 49 l10 3 -7 1",dark,2);}
  for(const y of [56,60])line("M153 "+y+" l-10 "+(y===56?-2:3),"#7d6754",.9);
}
function landAnimal(brush,kind,coat){
  const {path,ellipse,line,eye}=brush;
  const hoof=["giraffe","horse","zebra","deer","cow","sheep","goat","pig"].includes(kind);
  const tall=kind==="giraffe",longNeck=tall||kind==="horse"||kind==="zebra"||kind==="deer";
  const heavy=["bear","panda","elephant","pig"].includes(kind),rabbit=kind==="rabbit";
  const top=heavy?51:tall?50:rabbit?69:57, hip=rabbit?70:59,shoulder=rabbit?111:119;
  const underside=heavy?91:tall?74:rabbit?97:82;
  const leg=(x,y,end,far)=>{
    const c=(kind==="panda")?dark:far?"#998a78":coat;
    path("M"+x+" "+y+" q9 -4 13 1 l-2 15 "+(end-x-4)+" "+(109-y-15)+" q9 1 10 7 q-3 3 -15 2 l-3 -7 -7 -19Z",c);
    if(hoof)line("M"+(end+1)+" 117 l9 0",ink,2.4);
  };
  leg(hip+8,underside-7,hip+3,true);leg(shoulder-13,underside-6,shoulder+2,true);
  if(kind==="fox"||kind==="wolf"){
    path("M64 78 Q46 86 17 58 Q20 90 38 95 Q54 99 66 86Z",coat);
    path("M17 58 Q23 76 31 81 L31 74 38 79 34 70Z",ivory,"none");
  }else if(kind==="rabbit")ellipse(49,84,10,8,ivory,ink);
  else if(kind==="dog")path("M58 72 Q32 77 24 56 Q22 51 26 54 Q39 66 59 63Z",coat);
  else if(kind==="pig")line("M48 68 q-13 -1 -12 -10 q3 -7 8 -2 q2 5 -7 6",ink,2);
  else if(kind!=="bear"&&kind!=="panda"){
    line("M54 "+(top+8)+" Q42 67 40 83",ink,2.4);
    if(longNeck||kind==="cow")path("M40 77 q-7 4 -6 15 q8 -3 8 -13Z",kind==="zebra"?dark:"#725843");
  }
  ellipse((hip+shoulder)/2, (top+underside)/2, (shoulder-hip)/2+16,(underside-top)/2+5,coat,ink);
  leg(hip-6,underside-9,hip-13,false);leg(shoulder-4,underside-9,shoulder-4,false);
  if(kind==="rabbit"){ellipse(75,88,21,18,coat,ink);path("M70 102 q18 -4 24 8 l-24 1Z",coat);}
  const hx=tall?142:longNeck?144:heavy?142:137,hy=tall?23:longNeck?43:rabbit?66:57;
  if(longNeck)path("M107 "+top+" Q119 "+(top-4)+" "+(hx-12)+" "+hy+" L"+(hx+1)+" "+(hy+5)+" Q128 55 128 73 L114 77Z",coat);
  if(kind==="horse"||kind==="zebra")path("M112 58 Q120 35 134 32 L141 36 Q123 45 119 63Z",kind==="zebra"?dark:"#6e4d3d");
  if(kind==="giraffe"||kind==="deer"){
    for(const dx of [0,11]){
      line("M"+(hx-8+dx)+" "+(hy-3)+" l-3 -13",ink,2.3);
      if(tall)ellipse(hx-11+dx,hy-16,3,3,"#996641",ink,1);
      else line("M"+(hx-9+dx)+" "+(hy-9)+" l4 -6 m-6 2 -5 -4",ink,1.6);
    }
  }
  if(kind==="cow"||kind==="goat")path("M130 50 q-9 -10 -6 -15 q3 6 13 10 m6 0 q8 -5 9 -12 q4 8 -3 16",ivory);
  if(kind==="rabbit"){ellipse(hx-8,hy-15,5.5,20,coat,ink);ellipse(hx+4,hy-17,5,21,coat,ink);line("M"+(hx+4)+" "+(hy-32)+" v22","#c88f8a",2.5);}
  else if(["fox","wolf","horse","zebra","deer","goat","pig"].includes(kind))path("M"+(hx-12)+" "+(hy-5)+" l-1 -17 13 12 6 -8 3 14Z",coat);
  else if(kind!=="elephant"){ellipse(hx-10,hy-10,6,6.5,kind==="panda"?dark:coat,ink);ellipse(hx+8,hy-10,5.5,6,kind==="panda"?dark:coat,ink);}
  if(kind==="giraffe")path("M131 22 q-11 -10 -16 -7 q3 9 14 11Z",coat);
  if(kind==="elephant"){
    ellipse(141,59,24,21,coat,ink);path("M152 55 Q160 52 166 56 L169 85 Q170 96 179 88 Q183 85 183 91 Q175 108 164 98 Q157 93 157 79Z",coat);
    path("M133 45 Q115 36 111 53 Q108 69 125 79 Q137 76 141 53",coat);
    path("M156 70 q7 5 15 1 q-4 9 -13 7Z",ivory);
    eye(152,57);return;
  }
  const muzzle=longNeck||["dog","fox","wolf","cow","goat"].includes(kind)?18:9;
  path("M"+(hx-15)+" "+hy+" q-1 -13 10 -16 q15 -4 21 8 l"+muzzle+" 9 q1 7 -6 9 l-17 1 q-15 1 -21 -11Z",coat);
  if(kind==="dog")path("M125 47 q-10 0 -11 12 q-3 13 5 14 q10 -7 12 -22Z","#865d4c");
  if(kind==="panda"){ellipse(hx-6,hy-2,6,6,dark);ellipse(hx+8,hy-3,5,6,dark);}
  if(kind==="sheep"){
    for(const [x,y] of [[56,61],[66,54],[80,52],[95,51],[108,56],[119,58],[128,52]])ellipse(x,y,9,8,ivory,"#a69074",1.1);
  }
  if(kind==="goat")path("M146 67 l-3 12 -5 -12Z",ivory);
  if(kind==="zebra"){
    for(const [x,y] of [[57,57],[69,54],[82,53],[95,53],[108,53],[124,43]])path("M"+x+" "+y+" q5 -1 8 1 l-4 13 -2 5Z",dark,"none");
  }
  if(kind==="giraffe"){
    for(const [x,y,r] of [[59,56,5],[74,54,6],[86,65,6],[99,54,5],[113,65,4],[121,49,4],[130,37,3]])path("M"+x+" "+y+" l"+r+" -2 3 "+r+" -5 3 -5 -2Z","#a66f42","none");
  }
  if(kind==="cow"){path("M56 58 q9 -8 19 -3 q3 8 -5 16 q-12 3 -14 -3Z",dark,"none");path("M95 61 q7 -11 15 -6 q7 7 0 16 q-9 3 -15 -4Z",dark,"none");}
  const nx=hx+14+muzzle*.6;
  if(kind==="pig"){ellipse(nx,hy+5,8,5,"#c88480",ink,1);ellipse(nx+3,hy+4,1.1,1.6,ink);}
  else ellipse(nx,hy+2,3.4,2.4,ink);
  eye(hx+6,hy-4);line("M"+(nx-1)+" "+(hy+8)+" q-4 3 -8 1",ink,1);
}
function winged(brush,kind,coat){
  const {path,ellipse,line,eye}=brush;
  if(kind==="butterfly"){
    path("M93 72 C72 16 17 18 37 59 Q42 75 62 80 C38 85 56 123 76 102 L93 80Z",coat);
    path("M96 72 C118 16 171 18 153 59 Q146 76 126 80 C151 86 133 123 113 102 L96 80Z",coat);
    for(const [x,y] of [[55,48],[75,67],[67,91],[132,49],[115,67],[125,91]])ellipse(x,y,6.8,4,ivory,ink,1);
    ellipse(95,73,3.7,19,dark);line("M94 57 Q89 45 84 45 M96 56 Q103 44 108 44");return;
  }
  const upright=kind==="penguin"||kind==="owl";
  const y=upright?109:97;
  line("M89 "+(y-6)+" l-2 13 -8 2 m8 -2 5 2 M113 "+(y-5)+" l1 11 -6 3 m6 -3 7 2","#9c7449",2.8);
  if(!upright)path("M72 75 L38 61 45 76 33 74 Q51 91 77 89Z",coat);
  ellipse(99,upright?77:80,upright?28:38,upright?36:22,coat,ink);
  if(upright)ellipse(102,82,20,25,ivory,"none");
  else path("M111 69 Q84 63 67 82 Q87 86 107 79Z",coat);
  const x=upright?103:126,hy=upright?47:59;
  ellipse(x,hy,kind==="owl"?26:18,kind==="owl"?23:17,kind==="duck"?"#547668":coat,ink);
  if(kind==="owl"){
    path("M80 41 L77 22 91 32 M115 32 L129 22 127 44",coat);
    for(const ex of [94,113]){ellipse(ex,48,9,9,"#efdeb9",ink,1);eye(ex,48);}
    path("M100 55 l7 0 -4 7Z","#ba8a47");
  }else{path(kind==="duck"?"M138 63 q15 -3 22 3 q1 5 -23 7Z":"M"+(x+12)+" "+hy+" l16 5 -15 5Z","#c49a55");eye(x+6,hy-2);}
  if(kind==="penguin")path("M82 65 Q64 85 74 99 Q88 85 92 68Z",coat);
}
function water(brush,kind,coat){
  const {path,ellipse,line,eye}=brush;
  if(kind==="octopus"){
    for(let i=0;i<8;i++){const x=67+i*7;line("M"+x+" 77 q"+(i-4)*3+" 18 "+(i-4)*8+" 22 q-9 9 -13 1",ink,7);line("M"+x+" 77 q"+(i-4)*3+" 18 "+(i-4)*8+" 22 q-9 9 -13 1",coat,4.7);}
    ellipse(92,59,29,28,coat,ink);eye(83,63);eye(101,63);line("M85 75 q6 5 12 0");return;
  }
  if(kind==="whale")path("M66 70 Q47 73 42 55 Q30 39 17 46 Q21 59 35 61 Q21 60 16 71 Q34 79 46 68 L65 87Z",coat);
  else path(kind==="fish"?"M58 70 L28 48 32 69 24 89 59 78Z":"M58 68 L30 38 32 65 21 80 45 76 59 82Z",coat);
  if(kind!=="whale")path("M75 65 Q84 51 92 34 L105 58Z",coat);
  const d=kind==="dolphin"?"M49 71 Q73 47 110 51 Q134 51 148 67 L171 70 Q174 75 147 76 Q113 94 83 86 L49 78Z":kind==="shark"?"M46 72 Q98 45 138 63 L163 71 Q159 80 145 82 Q101 96 47 79Z":"M45 74 Q72 48 115 52 Q151 53 157 72 Q160 91 128 96 Q86 101 45 79Z";
  path(d,coat);path("M90 83 q10 5 25 -1 l-16 17Z",coat);
  if(kind==="fish")line("M129 60 q-9 14 0 27",ink,1.4);
  if(kind==="shark")line("M127 70 l-3 7 m-1 -8 -3 7 m-1 -8 -3 7",ink,1);
  if(kind==="whale")line("M108 47 q-4 -13 -13 -12 m13 12 q2 -15 10 -14","#709aa3",2.5);
  eye(141,69);line("M153 78 q-7 4 -11 3",ink,1.4);
}
function reptile(brush,kind,coat){
  const {path,ellipse,line,eye}=brush;
  if(kind==="snake"){
    const shape="M30 94 C69 116 111 80 83 74 C55 68 49 97 99 101 C139 105 142 84 133 70 Q128 56 142 50";
    line(shape,ink,11);line(shape,coat,7.5);ellipse(146,49,12,7,coat,ink);eye(151,46);line("M157 51 l9 2 4 -3 m-4 3 3 3","#b66762",1.4);return;
  }
  if(kind==="frog"){
    path("M85 92 Q63 64 50 85 Q44 97 74 103 L44 108 42 114 83 111 95 99Z",coat);
    ellipse(101,85,32,23,coat,ink);ellipse(130,69,25,15,coat,ink);
    ellipse(132,57,8,8,coat,ink);eye(134,55);line("M148 72 q-8 6 -20 3");
    path("M116 85 l-4 15 17 7 15 0 -8 5 -25 -4 -9 -11Z",coat);return;
  }
  for(const x of [70,112])path("M"+x+" 87 q-2 10 -6 13 l15 0 3 -11Z",coat);
  path("M119 77 Q131 78 138 71 Q150 60 160 71 Q166 80 153 84 L126 89Z",coat);eye(154,71);
  path("M61 84 L39 90 61 89Z",coat);
  path("M50 85 Q58 46 95 51 Q122 53 134 86 Q100 99 50 88Z","#81916a");
  line("M55 85 q42 8 74 -1 M71 66 l14 6 18 -4 8 -10 M85 72 l-4 13 m22 -17 6 16","#505e49",1.8);
}
export function drawAnimal(g,a,add){
    const p=toolsFor(g,add),coat=bodyColor(a,coats[a.kind]);
    if(["lion","lioness","cub","leopard","cheetah","tiger","cat"].includes(a.kind))feline(p,a.kind,coat);
    else if(["bird","duck","owl","penguin","butterfly"].includes(a.kind))winged(p,a.kind,coat);
    else if(["whale","shark","dolphin","fish","octopus"].includes(a.kind))water(p,a.kind,coat);
    else if(["snake","turtle","frog"].includes(a.kind))reptile(p,a.kind,coat);
    else landAnimal(p,a.kind,coat);
}
export function animalSheet(v,{canvas,add}){
  const n=v.animals.length,cols=n===1?1:n<=4?2:3,rows=Math.ceil(n/cols);
  const w=cols*202,h=rows*127+10;
  const root=canvas(w,h,{...v,summary:v.description});root.classList.add("animal-sheet");
  v.animals.forEach((a,i)=>{
    const row=Math.floor(i/cols),inRow=Math.min(cols,n-row*cols);
    const x=(i%cols+(cols-inRow)/2)*202+6,y=row*127+2;
    const nest=add(root,"g",{transform:"translate("+x+" "+y+")"});
    add(nest,"ellipse",{cx:99,cy:118.5,rx:66,ry:3.4,fill:"#e6dfd0"});
    const g=add(nest,"g",{"data-animal":a.kind,transform:a.facing==="left"?"translate(190 0) scale(-1 1)":"translate(0 0)"});
    if(a.kind==="cub")g.setAttribute("transform",g.getAttribute("transform")+" translate(25 30) scale(.75)");
    add(g,"title",{},a.kind==="cub"?"Lion cub":a.kind);
    drawAnimal(g,a,add);
  });
  return root;
}
export function sketchSheet(v,{canvas,add}){
  const root=canvas(100,75,v);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const m of v.marks){
    const [x,y,rx,ry]=m.points;
    if(m.kind==="ellipse"){
      left=Math.min(left,x-rx);top=Math.min(top,y-ry);
      right=Math.max(right,x+rx);bottom=Math.max(bottom,y+ry);
    }else for(let i=0;i<m.points.length;i+=2){
      left=Math.min(left,m.points[i]);top=Math.min(top,m.points[i+1]);
      right=Math.max(right,m.points[i]);bottom=Math.max(bottom,m.points[i+1]);
    }
  }
  const scale=Math.min(4,86/Math.max(1,right-left),60/Math.max(1,bottom-top));
  const tx=(100-(right-left)*scale)/2-left*scale,ty=(75-(bottom-top)*scale)/2-top*scale;
  const group=add(root,"g",{transform:"translate("+tx+" "+ty+") scale("+scale+")"});
  for(const m of v.marks){
    const [x,y,rx,ry]=m.points,p=[];
    for(let i=0;i<m.points.length;i+=2)p.push([m.points[i],m.points[i+1]]);
    const attrs={fill:pigments[m.fill]||"none",stroke:pigments[m.stroke]||"none","stroke-width":.72,"stroke-linejoin":"round","stroke-linecap":"round"};
    if(m.kind==="ellipse")add(group,"ellipse",{...attrs,cx:x,cy:y,rx,ry});
    else if(m.kind==="curve"){
      let d="M"+p[0].join(" ");
      for(let i=1;i<p.length-1;i++)d+=" Q"+p[i].join(" ")+" "+[(p[i][0]+p[i+1][0])/2,(p[i][1]+p[i+1][1])/2].join(" ");
      add(group,"path",{...attrs,d:d+" L"+p.at(-1).join(" ")});
    }else add(group,m.kind==="polygon"?"polygon":"polyline",{...attrs,points:p.map(pair=>pair.join(",")).join(" ")});
  }
  return root;
}

function longBody(brush,coat){
  const {path,line,ellipse,eye}=brush;
  path("M119 83 Q86 89 54 81 Q30 73 15 85 Q4 94 8 87 Q23 61 56 68 Q84 71 108 64 Q133 52 150 65 Q162 71 160 80 Q150 90 132 85Z",coat);
  for(const [x,y,dir] of [[68,79,-1],[84,70,-1],[118,70,1],[111,83,1]]){
    line("M"+x+" "+y+" l"+dir*8+" 8 "+dir*5+" 6",coat,5);
    line("M"+(x+13*dir)+" "+(y+14)+" l-5 2 m5 -2 3 4 m-3 -4 5 1",ink,1.25);
  }
  ellipse(149,74,9,4.2,coat);eye(146,69);line("M148 80 q6 2 9 -1",ink,1.25);
}
function insectBody(brush,coat){
  const {ellipse,line,eye}=brush;
  for(const x of [73,93,114])for(const d of [-1,1])line("M"+x+" 78 l"+(d*7)+" 9 "+(d*8)+" 9",ink,2);
  ellipse(71,73,20,14,coat,ink);ellipse(98,69,13,11,coat,ink);ellipse(118,64,12,12,coat,ink);eye(123,62);
}
function batBody(brush,coat){
  const {ellipse,path,line,eye}=brush;
  path("M95 63 Q70 57 50 24 L43 52 16 53 Q24 72 43 86 Q48 72 59 82 Q68 68 81 79 L93 88 105 86 116 78 Q128 68 136 82 Q147 71 154 85 Q172 74 184 52 L157 52 147 24 Q126 55 104 62Z",coat);
  line("M48 47 Q58 59 60 79 M148 48 Q140 62 136 79",ink,1);
  ellipse(99,77,10,19,coat,ink);path("M88 65 L87 48 96 56 Q99 54 102 56 L111 48 109 66Z",coat);
  eye(96,64);eye(103,64);
}
const baseAnatomy={cat:"cat",canine:"wolf",hoofed:"horse",rodent:"rabbit",bear:"bear",rabbit:"rabbit","long-neck":"giraffe",bird:"bird",owl:"owl",fish:"fish",shark:"shark",whale:"whale",turtle:"turtle",snake:"snake",frog:"frog",butterfly:"butterfly",octopus:"octopus"};
function profileAnimal(brush,a){
  const {path,ellipse,line,eye}=brush,coat=pigments[a.coat],kind=baseAnatomy[a.body];
  const elongated=["lizard","salamander"].includes(a.body);
  if(elongated)longBody(brush,coat);
  else if(a.body==="bat")batBody(brush,coat);
  else if(a.body==="insect")insectBody(brush,coat);
  else if(a.body==="rodent"){
    path("M56 85 Q36 96 14 85","none",ink,2.4);
    ellipse(87,83,36,21,coat,ink);ellipse(124,75,19,15,coat,ink);
    ellipse(116,61,6,6,coat,ink);ellipse(129,60,5,5,coat,ink);
    for(const x of [69,107])path("M"+x+" 99 q8 -1 9 3 l4 4 -15 0Z",coat);
    eye(131,73);ellipse(142,79,3,2,ink);
  }else if(kind==="cat")feline(brush,kind,coat);
  else if(["bird","owl","butterfly"].includes(kind))winged(brush,kind,coat);
  else if(["fish","shark","whale","octopus"].includes(kind))water(brush,kind,coat);
  else if(["snake","turtle","frog"].includes(kind))reptile(brush,kind,coat);
  else landAnimal(brush,kind,coat);
  const ground=elongated?75:kind==="bird"||a.body==="rodent"?76:65;
  if(a.marking==="spots")for(const [x,dy] of [[72,0],[86,-4],[97,3],[108,-4]])ellipse(x,ground+dy,2.5,1.9,ink);
  if(a.marking==="stripes")for(const x of [70,83,97,110])line("M"+x+" "+(ground-7)+" l4 7 -2 4",ink,2.5);
  if(a.marking==="scales"||a.traits.includes("shell plates"))for(const x of [65,77,89,101,113])line("M"+x+" "+ground+" q5 7 10 0",ink,1.3);
  for(const t of new Set(a.traits)){
    if(t==="feathery gills"){
      for(const [x,y,dx,dy] of [[131,68,-13,-22],[132,69,-23,-13],[131,73,-25,-2],[146,67,6,-16]]){
        const color="#b56d8b";line("M"+x+" "+y+" l"+dx+" "+dy,color,2.4);
        for(const frac of [.43,.63,.83]){const bx=x+dx*frac,by=y+dy*frac;line("M"+bx+" "+by+" l"+(dx*.25-dy*.19)+" "+(dy*.25+dx*.19)+" M"+bx+" "+by+" l"+(dx*.25+dy*.19)+" "+(dy*.25-dx*.19),color,1.45);}
      }
    }else if(t==="antlers")line("M132 40 l-4 -17 4 -7 m-3 15 -7 -6 M143 39 l4 -19 -3 -6 m2 11 7 -6",ink,2);
    else if(t==="nose horn")path("M147 53 l8 -16 2 18Z",ivory);
    else if(t==="quills")for(let i=0;i<11;i++)line("M"+(58+i*5)+" "+(ground-6)+" l-8 -14",dark,1.8);
    else if(t==="crest")path("M124 53 q0 -17 -9 -22 q13 2 18 17Z",coat);
    else if(t==="tusks")path("M151 68 q12 7 20 -6 q-1 17 -19 13Z",ivory);
    else if(t==="whiskers")line("M141 77 l14 -3 m-14 5 16 1",ink,.9);
    else if(t==="flippers")path("M95 84 q13 0 23 12 q-15 2 -27 -5Z",coat);
    else if(t==="webbed feet")path("M106 96 l11 4 8 -1 -4 6 -15 -2Z",coat);
    else if(t==="tail fin")path(elongated?"M61 70 Q35 44 11 78 Q32 65 62 80Z":"M56 73 l-21 -17 3 20 -8 8 25 -2Z",coat);
    else if(t==="ringed tail")line("M30 83 l-1 6 m7 -7 -1 6 m7 -6 -1 6",ink,2.3);
    else if(t==="long snout")path("M139 74 q17 0 25 8 q-13 2 -23 -2Z",coat);
    else if(t==="long ears"&&kind!=="rabbit"){ellipse(125,52,4.5,16,coat,ink);ellipse(135,50,4.8,17,coat,ink);}
    else if(t==="antennae")line("M116 57 q-5 -14 -13 -15 m19 14 q5 -15 14 -16",ink,1.5);
  }
}
export function portraitSheet(v,{canvas,add}){
  const count=v.subjects.length,cols=count===1?1:2,rows=Math.ceil(count/cols);
  const summary=v.summary||v.subjects.map(a=>[a.name,...a.traits].join(", ")).join(". ");
  const root=canvas(cols*202,rows*127+10,{...v,summary});
  v.subjects.forEach((a,i)=>{
    const row=Math.floor(i/cols),inRow=Math.min(cols,count-row*cols);
    const g=add(root,"g",{transform:"translate("+((i%cols+(cols-inRow)/2)*202+6)+" "+(row*127+2)+")","data-animal":a.name,"data-body":a.body,"data-traits":a.traits.join(",")});
    add(g,"title",{},a.name);profileAnimal(toolsFor(g,add),a);
  });
  return root;
}
