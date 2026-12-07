import {friedEgg,drawMealSeafood} from "./plated-art.js";
import {mealPartName} from "./food-illustration.js";

const rim="#466c6c",line="#6b4633";
const placements=[
  [225,157,1.05],[384,165,1.02],[318,234,.69],
  [310,99,.63],[155,196,.61],[473,182,.62]
];
function brush(group,add){
  return {
    path:(d,fill="none",stroke=line,width=2)=>add(group,"path",{d,fill,stroke,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round"}),
    ellipse:(cx,cy,rx,ry,fill,stroke="none",width=1)=>add(group,"ellipse",{cx,cy,rx,ry,fill,stroke,"stroke-width":width})
  };
}
function rice(g,add,broken){
  const {ellipse,path}=brush(g,add);
  ellipse(0,29,75,14,"#a59c7d");
  path("M-77 20 Q-76 7 -65 2 Q-59 -23 -40 -30 Q-35 -45 -13 -46 Q8 -55 24 -45 Q45 -44 53 -28 Q69 -19 69 -5 Q81 5 75 19 Q65 40 -5 40 Q-55 40 -77 20Z","#f3e9cb","#8e8061",2.3);
  path("M-72 18 Q-44 36 -3 34 Q50 36 74 15 Q68 40 -4 40 Q-50 40 -72 23Z","#dbcfaa","none");
  // Vary the orientation and length of each grain within the curved rows.
  const rows=[[-37,23],[-28,40],[-20,53],[-11,59],[-2,66],[7,68],[16,62],[25,47]];
  rows.forEach(([y,r],row)=>{
    const n=Math.ceil(r/(broken?5.6:7.8));
    for(let i=0;i<n;i++){
      const jitter=(i*17+row*19)%11;
      const x=-r+2*r*(i+.25+jitter/19)/n,dy=y+((i+row*3)%5)-2;
      const length=broken?3.0+jitter*.23:7+jitter*.31;
      const angle=((jitter*17+row*11)%97)-48;
      const grain=ellipse(x,dy,length,1.45+(i%3)*.18,(i+row)%3?"#fff7df":"#e5d4ad",(i+2*row)%4?"#d6c39b":"#eee3c5",.65);
      grain.setAttribute("transform","rotate("+angle+" "+x+" "+dy+")");
      if((i+row)%2===0)path("M"+(x-length*.64)+" "+(dy+.8)+" q1 1.2 2.8 .8","none","#cfbd93",.7);
    }
  });
  for(const [x,y,a] of [[-70,31,20],[-63,35,-14],[59,31,23],[69,26,-20],[-81,22,-31]]){
    ellipse(x,y,broken?3.4:5.3,1.45,"#f6ebcb","#ab9870",.75).setAttribute("transform","rotate("+a+" "+x+" "+y+")");
  }
}
function pork(g,add){
  brush(g,add).ellipse(0,32,70,15,"#b1a18a");
  const cuts=[[-18,-32,-12,1.01],[-10,-12,-8,.97],[0,9,-11,1.03],[12,32,-7,1]];
  for(const [i,[x,y,angle,scale]] of cuts.entries()){
    const piece=add(g,"g",{transform:"translate("+x+" "+y+") rotate("+angle+") scale("+scale+")","data-cut":i+1});
    const {path:p,ellipse:e}=brush(piece,add);
    // A browned top and an exposed cross-section with alternating lean and fat.
    p("M-49 -9 Q-42 -14 -32 -12 Q-17 -11 -5 -15 Q9 -18 26 -14 Q42 -12 49 -14 L51 -4 L47 11 Q37 16 25 15 Q11 13 0 17 Q-11 20 -26 17 L-43 15 Q-49 11 -49 4Z","#9f5747","#613d31",2.0);
    p("M-48 -7 Q-36 -10 -24 -7 Q-11 -4 1 -10 Q13 -15 25 -10 Q37 -6 50 -12 L50 -6 Q41 -1 29 -3 Q18 -9 4 -5 Q-9 1 -24 -2 Q-39 -6 -48 -1Z","#f6d3ac","#bb8570",.75);
    p("M-48 4 Q-36 0 -26 4 Q-13 7 0 2 Q13 -3 25 1 Q37 5 49 -1 L48 4 Q37 11 26 7 Q14 2 2 7 Q-13 13 -26 9 Q-38 6 -47 10Z","#e5ac92","#ad715b",.75);
    p("M-46 11 Q-36 7 -23 12 Q-12 15 1 10 Q12 5 26 10 Q37 13 47 7 L46 11 Q37 16 25 14 Q11 11 -1 16 Q-14 20 -26 16 L-43 14Z","#f5d5aa","none");
    p("M-50 -8 Q-46 -16 -34 -23 Q-26 -25 -13 -23 Q-1 -22 11 -25 Q20 -27 31 -23 L48 -18 Q52 -17 50 -13 Q39 -8 29 -11 Q12 -17 0 -12 Q-13 -7 -26 -9 Q-39 -12 -50 -6Z","#96532e","#683c29",1.6);
    p("M-45 -12 Q-36 -18 -28 -19 Q-22 -19 -17 -18 M-5 -17 Q4 -17 13 -20 M25 -20 l12 3","none","#d78b4b",2.8);
    for(const [sx,sy,rx] of [[-32,-17,1.7],[-22,-20,1],[-16,-15,1.2],[3,-18,1.6],[15,-20,1],[23,-18,1.9],[35,-16,1.2]]){
      e(sx+(i%2)*2,sy,rx,.8,"#754025");
      e(sx+2,sy-1,rx*.66,.6,"#e3aa62");
    }
    p("M-39 2 l6 1 m5 1 l3 1 M8 -2 l4 -1 M30 6 l5 1","none","#b86e5e",.9);
  }
}
function side(g,add,kind){
  const {path:p,ellipse:e}=brush(g,add);
  if(kind==="egg"){friedEgg(g,add);return;}
  if(["salmon","tuna","shrimp","avocado"].includes(kind)){drawMealSeafood(g,add,kind);return;}
  if(kind==="cucumber"||kind==="tomato"){
    for(const [x,y,a] of [[-23,-5,-15],[-2,2,4],[17,10,17]]){
      const slice=add(g,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"}),{ellipse:o,path:f}=brush(slice,add);
      if(kind==="cucumber"){
        o(0,0,23,16,"#729565","#547253",2);o(0,-1,19,12,"#d1da9c");for(const [cx,cy] of [[-8,2],[-3,-4],[5,-3],[9,3],[1,5]])o(cx,cy,2.8,1.6,"#e9edc1");
      }else{
        o(0,0,24,17,"#bf634b","#984d3a",2);o(0,-1,19,13,"#dc8766");f("M-16 3 Q-8 -8 -1 -1 Q8 -10 14 0 M-1 -1 l5 10","none","#f2ad76",2);
      }
    }return;
  }
  if(kind==="scallions"){
    for(const [x,y,a] of [[-28,0,-15],[-13,-14,15],[4,-4,8],[21,-10,23],[18,10,-13],[-6,15,25],[-23,14,8],[30,3,-22]]){
      const ring=add(g,"g",{transform:"translate("+x+" "+y+") rotate("+a+")"});brush(ring,add).ellipse(0,0,7,4,"#b7c88f","#64915c",2.4);
    }return;
  }
  if(kind==="tofu"){
    for(const [x,y] of [[-23,-17],[12,-9],[-6,13],[29,17]]){
      const cube=add(g,"g",{transform:"translate("+x+" "+y+")"}),{path:f}=brush(cube,add);
      f("M-20 -10 l20 -8 20 7 -19 9Z","#edcc89","#99764d",1.6);f("M-20 -10 l21 8 1 20 -21 -9Z","#d7a869","#99764d",1.6);f("M1 -2 l19 -9 -1 20 -17 9Z","#e8bf7f","#99764d",1.6);
    }return;
  }
  const chicken=kind==="chicken";
  p(chicken?"M-57 12 Q-64 -7 -40 -27 Q-17 -47 8 -35 Q14 -25 35 -20 Q60 -17 66 0 Q71 18 46 29 Q-13 45 -50 24Z":"M-61 10 Q-65 -28 -35 -36 Q-9 -45 18 -27 L50 -33 Q61 -36 68 -25 Q72 -16 58 -11 L42 -4 Q51 18 28 30 Q-15 48 -49 28Z",chicken?"#d6a167":"#b8764b","#845237",2.4);
  for(const x of [-37,-18,2,22])p("M"+x+" 13 q11 -8 18 -24","none",chicken?"#a76d43":"#7e4b34",2.8);
  if(!chicken)p("M23 -24 q12 4 25 -4 l9 -2","none","#e6c69a",4);
}
export function mealSheet(meal,{canvas,add}){
  const root=canvas(640,328,meal);root.classList.add("meal-sheet");
  const {ellipse:e,path:p}=brush(root,add),bowl=meal.vessel==="bowl";
  e(321,195,240,111,"#ded5bc");
  if(bowl)p("M74 144 C99 240 178 295 319 300 C462 295 552 235 566 144Z","#739794",rim,2.4);
  e(320,bowl?144:163,247,bowl?99:125,"#b6c8bd",rim,2.4);
  e(320,bowl?140:158,244,bowl?97:123,"#edeedc",rim,1.6);
  e(320,bowl?141:158,222,bowl?80:102,"#f7efda","#8eaaa0",1.6);
  if(!bowl){
    p("M93 143 Q116 63 258 44 M378 274 Q495 263 548 207","none","#faf7e8",4);
    for(const [x,y,a] of [[122,103,-35],[141,83,-31],[166,68,-24],[470,244,-30],[492,232,-35],[513,218,-39]]){
      p("M"+x+" "+y+" q8 -6 16 -5","none","#85a69d",2).setAttribute("transform","rotate("+a+" "+x+" "+y+")");
    }
  }
  const parts=[...meal.parts].sort((a,b)=>placements[a.slot][1]-placements[b.slot][1]);
  for(const part of parts){
    const [x,y,s]=placements[part.slot],group=add(root,"g",{"data-food":part.kind,"data-part-id":part.id,"data-slot":part.slot,transform:"translate("+x+" "+(bowl?140+(y-158)*.75:y)+") scale("+s+")"});
    add(group,"title",{},mealPartName(part.kind));
    if(part.kind==="rice"||part.kind==="brokenrice")rice(group,add,part.kind==="brokenrice");
    else if(part.kind==="porkbelly")pork(group,add);
    else side(group,add,part.kind);
  }
  return root;
}
