import {tropicalFruit} from "./fruit-glyphs.js";
import {objectGlyph} from "./object-art.js";
import {paint} from "./scene-catalog.js";
import {objectName,sceneX,sceneY} from "./editable-scene.js";
import {wildlife} from "./animal-scenes.js";
import {drawAnimal} from "./animal-art.js";

const ink="#493d37", cream="#fff2d8", rye="#cf985f", green="#799363", red="#bd6552", blue="#6593a0";
function pen(group,add){
  const draw=(tag,attrs)=>add(group,tag,attrs);
  const path=(d,fill="none",stroke=ink,width=1.8)=>draw("path",{d,fill,stroke,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round"});
  const oval=(cx,cy,rx,ry,fill,stroke=ink,w=1.6)=>draw("ellipse",{cx,cy,rx,ry,fill,stroke,"stroke-width":w});
  const rect=(x,y,width,height,fill,rx=2,stroke=ink)=>draw("rect",{x,y,width,height,rx,fill,stroke,"stroke-width":1.7});
  return {path,oval,rect};
}
function glyph(g,add,kind,tint){
  const {path:p,oval:o,rect:r}=pen(g,add);
  const col=paint[tint], c=base=>col||base;
  if(tropicalFruit(kind,{path:p,oval:o},c))return;
  if(objectGlyph(g,add,kind,col))return;
  if(Object.hasOwn(wildlife,kind)){drawAnimal(add(g,"g",{transform:"translate(-9 -1) scale(.61)"}),{kind,color:tint,facing:"right"},add);return;}
  switch(kind){
    case "pho":case "noodles":case "rice":case "bowl":{
      const inside=kind==="rice"?"#f3e4c5":kind==="bowl"?"#e9ddc1":"#b97f45";
      p("M6 37 C11 59 25 74 49 74 C75 74 91 58 97 37Z",c("#588790"));o(51,37,45,13,"#fcf0d6");o(51,38,39,9,inside);
      if(kind==="pho"||kind==="noodles"){
        for(const x of [25,42,59])p("M"+x+" 38 q8 -7 16 0 t15 -1","none","#f4db99",2.5);
        for(const x of [34,51]){p("M"+x+" 34 q2 -12 12 -6 q-2 8 -12 6Z","#659055");}
        o(71,39,7,3,"#a86750");p("M68 30 L92 6 M74 30 L101 10","none","#88633d",2);
      }else if(kind==="rice"){for(const y of [34,39,42])for(const x of [30,41,55,66])p("M"+x+" "+y+" l3 -1","none","#b9a887",1);}
      p("M21 55 Q49 72 82 53","none","#ecd1a5",2);break;
    }
    case "roll":p("M14 55 Q9 48 19 41 L72 16 Q79 14 87 24 Q95 35 84 42 L30 68 Q20 72 14 55Z",c("#eddbab"));o(24,56,10,12,"#eee4c6");p("M17 56 l6 -7 6 7 -5 5Z","#91a069");p("M26 55 l-2 7 M40 39 q5 9 9 11 M58 29 q5 9 10 11","none","#bc976c",1.7);break;
    case "lime":case "lemon":p("M12 35 Q53 84 88 31 L81 28 Q49 52 16 32Z",c(kind==="lime"?"#688e52":"#d9b64b"));p("M15 32 Q48 68 83 30 L47 27Z",kind==="lime"?"#bfcd75":"#f4df84");p("M47 29 l-14 12 M47 29 l3 20 M47 29 l18 12","none",cream,2.1);break;
    case "icedcoffee":case "water":case "juice":case "milk":{
      p("M29 13 L77 13 71 72 Q53 80 36 72Z","#f4edda");
      p("M33 27 Q52 31 73 26 L68 70 Q52 75 39 69Z",c(({icedcoffee:"#966744",water:"#b5d5d9",juice:"#edb658",milk:"#fff9df"})[kind]));
      o(53,13,24,5,"#fbf2df");p("M42 35 l3 22","none","#fff4db",2);
      if(kind==="icedcoffee"){p("M57 27 L69 3 80 3","none","#59796b",3);for(const x of [39,53])p("M"+x+" 32 l7 -4 5 5 -6 6Z","#debe91","#ae916b",1);}
      break;
    }
    case "coffee":case "tea":o(49,67,34,6,"#ded3b7");p("M67 32 C94 18 92 57 68 59","none",ink,5);p("M20 29 L72 29 67 59 Q59 71 39 65 Q24 63 23 46Z",c(kind==="tea"?"#759886":"#c78768"));o(46,29,26,7,"#f3e5c8");o(46,30,21,4,kind==="tea"?"#c99e59":"#76513e");p("M41 19 q-5 -4 0 -10 m12 9 q5 -5 1 -9","none","#9e9985",1.5);break;
    case "pizza":o(50,43,39,25,c("#cf945f"));o(50,41,34,21,"#ecd28c");for(const [x,y] of [[34,38],[59,32],[61,49],[44,50]])o(x,y,5,3,red);p("M17 32 l65 20 M54 21 l-8 40 M25 59 l49 -34","none","#b69255",1.2);break;
    case "sushi":for(const x of [33,67]){p("M"+(x-15)+" 41 v20 q15 12 30 0 v-20Z",c("#526958"));o(x,41,15,9,"#f1e7ca");o(x,41,7,4,"#d88765");}break;
    case "burger":p("M13 41 Q20 9 54 13 Q82 15 88 41Z",c(rye));for(const x of [32,44,60,73])p("M"+x+" 28 l3 -2","none",cream,2);p("M14 47 l9 -4 11 4 8 -3 10 3 14 -4 15 3 7 -2 -3 9 -67 0Z",green);r(15,51,69,9,"#80503e",4);p("M13 61 h75 q-5 14 -22 13 H31 q-12 -2 -18 -13Z",rye);break;
    case "sandwich":p("M9 51 L56 14 90 57 44 67Z",c("#e2ba7b"));p("M11 52 l32 11 46 -8 -2 6 -44 11 -31 -13Z","#789464");p("M12 61 l31 11 44 -11 -3 6 -42 11 -28 -9Z","#c59667");break;
    case "bread":p("M10 53 Q3 42 29 27 Q57 13 80 20 Q101 29 84 44 Q57 65 23 66 Q14 66 10 53Z",c(rye));for(const x of [30,46,63])p("M"+x+" 30 l8 12","none","#f1d5a0",3);break;
    case "egg":p("M10 47 Q8 32 23 31 Q34 16 51 25 Q72 18 82 33 Q98 40 84 55 Q69 67 52 62 Q23 71 10 47Z","#f7efd9");o(53,42,14,11,c("#e7b150"));break;
    case "banana":
      p("M12 25 C26 47 44 52 61 47 C71 44 79 35 82 23 L82 17 L88 14 L91 19 L87 25 C91 40 78 59 62 65 C41 76 17 64 10 42 Q6 33 9 26Z",c("#f2c74e"));
      p("M13 37 C27 61 55 69 78 44","none","#b78d3c",1.7);
      p("M19 39 Q39 58 61 51","none","#fff0a0",2.3);
      p("M82 18 l6 -4 3 5 -5 4Z","#836447");
      p("M9 26 l4 -1 2 5 -5 2Z","#715741");
      break;
    case "strawberry":
      p("M51 26 C33 13 15 25 19 42 C23 57 38 72 48 75 C60 74 78 54 83 39 C88 22 66 15 51 26Z",c("#d55250"));
      p("M50 26 l-14 7 5 -10 -16 -2 17 -4 -4 -8 13 9 10 -10 -1 12 15 1 -16 8 -5 -4 -5 10Z","#608454");
      for(const [x,y] of [[28,37],[41,37],[54,40],[69,35],[34,48],[47,51],[62,50],[42,60],[55,62]])
        p("M"+x+" "+y+" l-1 3","none","#ffe5a4",2);
      break;
    case "grape":case "grapebunch":
      if(kind==="grape"){o(50,48,19,21,c("#78578d"));p("M41 37 q3 -4 7 -5","none","#b69ac4",2.5);break;}
      p("M48 29 Q48 16 61 8","none","#726348",3);
      p("M51 21 Q53 7 77 11 Q72 25 51 21Z",green);
      for(const [x,y,rad] of [[40,32,12],[58,31,12],[71,43,10],[32,44,11],[49,44,12],[60,53,11],[41,56,11],[50,66,10]]){
        o(x,y,rad,rad,c("#78578d"));p("M"+(x-5)+" "+(y-3)+" q2 -3 5 -3","none","#c5a5d1",1.7);
      }
      break;
    case "watermelon":case "melonslice":
      if(kind==="watermelon"){
        o(50,47,37,25,c("#759b63"));
        p("M23 34 Q44 20 76 36 M16 44 Q49 29 85 47 M18 55 Q44 41 82 56 M31 65 Q56 54 73 63","none","#547f53",2.8);
      }else{
        p("M11 32 L88 22 Q83 65 50 72 Q21 72 11 32Z","#568659");
        p("M15 33 L85 24 Q77 60 49 66 Q25 65 15 33Z","#e2e7b0","none");
        p("M18 34 L82 26 Q75 55 49 61 Q29 60 18 34Z",c("#df7268"),"none");
        for(const [x,y] of [[32,42],[45,48],[55,37],[62,46],[71,33]])o(x,y,1.3,2.3,ink,ink,.6);
      }
      break;
    case "mango":
      p("M66 16 C80 20 86 33 76 45 C68 55 69 67 54 72 C36 78 17 66 18 48 C19 32 35 32 43 24 Q55 12 66 16Z",c("#e9ae55"));
      p("M26 51 Q26 65 45 67","none","#d0814c",3);
      p("M60 19 q1 -8 9 -11","none","#71593b",2.5);
      break;
    case "pineapple":
      p("M49 34 L30 11 44 18 41 2 53 19 60 3 60 20 76 11 61 34Z","#699065");
      p("M51 25 C32 24 24 40 27 56 Q29 74 49 75 Q70 77 75 56 C78 40 68 25 51 25Z",c("#ddb052"));
      p("M29 43 l30 29 M33 32 l38 32 M47 27 l27 24 M70 36 L35 67 M75 49 L48 74 M58 28 L29 53","none","#ab8043",1.4);
      break;
    case "peach":
      p("M52 28 C31 15 15 28 21 49 Q26 67 48 74 Q56 76 65 67 C84 54 86 33 74 26 Q65 20 52 28Z",c("#eaa07c"));
      p("M55 27 Q42 45 52 69","none","#bf755b",1.9);p("M53 26 q1 -9 8 -14","none","#745e40",2.7);
      p("M57 18 q-8 -12 -21 -8 5 12 21 8Z",green);
      break;
    case "cherry":
      p("M47 41 Q47 23 67 8","none","#637d4d",3);p("M60 14 q7 -8 18 -4 -5 10 -18 4Z",green);
      p("M48 40 C27 31 20 48 28 60 C36 76 55 77 65 62 C77 44 67 32 48 40Z",c("#ae4658"));
      p("M33 49 q1 -5 7 -6","none","#f2b8ad",2.8);
      break;
    case "kiwi":
      o(51,46,31,26,"#9b7852");o(50,44,28,23,c("#a4bb6a"));o(50,44,7,10,"#ebe7bc","none");
      for(let i=0;i<14;i++){const angle=i*Math.PI/7;o(50+Math.cos(angle)*13,44+Math.sin(angle)*14,1.1,1.5,ink,ink,.6);}
      break;
    case "blueberry":
      o(50,48,22,23,c("#647caa"));
      p("M44 30 l4 3 5 -3 1 5 6 1 -5 4 -5 -2 -4 3 1 -6Z","#495c80");
      p("M33 46 q1 -7 5 -9","none","#b7c9d7",2.5);
      break;
    case "apple":case "pear":case "orange":{
      if(kind==="pear")p("M47 21 Q41 40 30 47 Q18 70 44 73 Q76 79 75 57 Q74 48 62 38 L55 23Z",c("#adbd72"));
      else if(kind==="orange")o(51,47,24,24,c("#d99752"));
      else {
        p("M50 28 Q25 16 25 43 Q24 64 42 73 Q49 75 53 69 Q65 78 75 59 Q88 30 67 26 Q56 24 50 28Z",c("#cc4647"));
        p("M31 43 Q31 35 38 33","none","#f7d3b8",2.1);
      }
      p("M50 28 q4 -12 3 -17","none","#71593b",3);p("M52 19 q10 -14 20 -5 -7 9 -20 5Z",green);break;
    }
    case "plate":o(52,50,41,16,c("#d6e3da"));o(52,50,31,10,"#f8f2de","#a9b9ad",1.2);break;
    case "fork":case "spoon":p("M43 68 L57 34","none",ink,5);if(kind==="spoon")o(60,25,9,15,c("#b7c6bf"));else p("M48 24 l-2 10 12 5 9 -17 M54 34 l5 -15","none",c("#6f8589"),3);break;
    case "laptop":p("M20 12 h63 l-5 45 H17Z",c("#737d7d"));p("M25 17 h51 l-4 33 H22Z","#b3d2cf");p("M17 57 h62 l13 12 -75 2 -10 -6Z","#c8cbc0");p("M29 60 h39 m-28 6 h13","none","#687e7d",1.6);break;
    case "notebook":case "book":p("M19 23 l53 -8 10 50 -55 9Z",c(kind==="book"?"#bc7860":"#78978a"));p("M27 73 l55 -9 1 4 -55 9Z",cream);p("M27 24 l8 44","none","#d4c4a0",2);if(kind==="notebook")for(const y of [29,39,49,59])p("M17 "+y+" q7 -5 13 -2","none",ink,1.8);r(40,31,23,9,cream);break;
    case "calculator":r(26,8,50,64,c("#677879"),5);r(32,15,38,15,"#c5d4b2");for(const y of [38,49,60])for(const x of [34,46,58])r(x,y,8,6,x===58?"#d7aa78":"#e6dfcc",1);break;
    case "pencil":p("M19 65 l5 -15 50 -39 8 11 -49 39Z",c("#d4ac59"));p("M19 65 l5 -15 9 11Z","#e9d4ab");p("M19 65 l3 -7 4 4Z",ink);break;
    case "backpack":p("M36 27 q0 -21 13 -21 q15 0 16 19","none",ink,4);r(23,22,56,53,c("#a77762"),11);r(32,49,38,18,"#ceaa82",5);p("M28 39 q24 -8 46 1","none",cream);break;
    case "lamp":o(47,69,24,4,"#8b9c96");p("M49 67 L40 42 59 20","none",ink,4);p("M47 29 l15 -19 19 24 -27 8Z",c("#d9ac66"));break;
    case "phone":r(35,6,31,66,c("#606b70"),5);r(39,13,23,47,"#a5c3c4",2);o(50,66,2,2,cream);break;
    case "train":case "bus":case "car":{
      const car=kind==="car";p(car?"M7 47 L21 42 34 25 63 25 76 41 90 44 94 58 H6Z":"M5 20 Q6 14 13 14 H80 Q89 15 94 35 L95 58 Q91 65 78 65 H10 Q4 65 4 56Z",c(car?"#9faf8f":kind==="train"?"#72959f":"#dbaf62"));
      if(car)p("M24 41 l12 -12 h11 v12Z M52 29 h10 l10 12 H52Z","#daebe2");
      else{for(const x of [12,29,46,63])r(x,23,13,15,"#d7e6da",2);p("M82 22 l6 13 h-7Z",cream);p("M7 46 h82","none","#e6cf9e",3);}
      for(const x of [23,73]){o(x,62,8,8,ink);o(x,62,3,3,"#cfcbc0");}break;
    }
    case "plane":p("M5 43 L41 37 51 10 60 10 56 37 86 34 Q100 35 92 41 L57 49 58 68 51 68 44 51 20 52 10 61 6 60 10 48Z",c("#b4c5c4"));break;
    case "boat":p("M10 53 h82 l-14 17 H26Z",c("#a26f55"));p("M49 51 V6 L25 47 H46 M55 16 l24 31 H55Z","#f2dfb4");break;
    case "bench":for(const y of [30,42,54])r(11,y,79,7,c(rye));p("M21 23 v47 m59 -47 v47","none",ink,3);break;
    case "house":case "shop":case "building":{
      if(kind==="building"){r(26,7,51,68,c("#c4a78b"));for(const y of [15,31,47])for(const x of [33,48,63])r(x,y,8,10,"#b8ceca",1);r(46,61,12,13,"#6d7874");}
      else{r(20,31,63,43,c("#e2c193"));if(kind==="house")p("M13 34 L50 6 88 34Z","#aa6c56");else{r(18,19,67,12,"#e5cfac");p("M17 32 h68 l4 11 H12Z","#80988b");}r(31,45,14,13,"#b5d2d0");r(57,44,15,30,"#93715a");}break;
    }
    case "tree":case "orangetree":case "peartree":case "appletree":{
      p("M44 74 l4 -30 -12 -12 3 -3 13 10 9 -14 3 2 -9 19 3 28Z","#977758");
      p("M22 46 Q6 35 25 24 Q20 10 40 11 Q55 -4 68 11 Q89 8 85 27 Q101 42 78 48 Q67 58 52 49 Q31 57 22 46Z",c("#8ca171"));
      if(kind!=="tree")for(const [x,y] of [[31,32],[49,20],[72,35],[51,43]]){if(kind==="peartree")p("M"+x+" "+(y-4)+" q-2 5 -4 8 q0 4 5 3 5 -2 1 -7Z","#d9bb63","#6c754b",1);else o(x,y,4.3,4.3,kind==="orangetree"?"#e2984c":"#c86453","#826e48",1);}break;
    }
    case "flower":p("M52 71 V30 M51 57 q-17 0 -19 -11 13 1 19 11 M53 49 q10 -14 20 -12 -6 10 -20 12","none",green,3);for(const [x,y] of [[52,18],[64,26],[61,39],[45,39],[39,26]])o(x,y,8,8,c("#bf8392"));o(52,29,6,6,"#e2b75e");break;
    case "mountain":p("M4 68 L42 13 58 36 69 24 99 68Z",c("#92a5a0"));p("M30 31 l12 -18 11 17 -8 -2 -4 4 -4 -6Z",cream);break;
    case "river":p("M19 10 C95 27 6 45 73 74 H95 C34 43 110 26 42 10Z",c("#8cbac1"));p("M50 33 q14 7 2 12 M69 62 l10 5","none",cream);break;
    case "cloud":p("M12 54 Q2 39 20 36 Q22 18 39 24 Q50 8 65 25 Q84 21 85 39 Q101 46 87 54Z",c("#f1efdf"));break;
    case "person":o(50,13,9,9,"#dec3a2");p("M49 25 l-3 21 M46 31 l-13 12 m15 -12 12 12 M46 46 l-9 24 m9 -24 13 24","none",ink,4);p("M49 27 l-3 14","none",c("#7d9893"),7);break;
  }
}
function background(root,v,add){
  const {path,rect,oval}=pen(root,add),out=["station","farm","park","beach","street","landscape"].includes(v.setting);
  if(out){rect(0,0,684,300,"#e3edef",0,"none");path("M0 155 Q101 115 213 147 T448 138 Q560 111 684 148 V300 H0Z",v.setting==="beach"?"#d7c8a3":"#ced6b7","none");}
  if(v.setting==="farm"||v.setting==="park"){path("M0 185 Q180 125 359 164 T684 161 V300 H0Z","#b2c19b","none");for(const x of [-200,-60,80,220,360,500])path("M"+x+" 297 q100 -70 186 -127","none","#cbd3ad",3);}
  if(v.setting==="station"){rect(0,190,684,61,"#c3c9bd",0,"none");path("M0 201 H684 M0 238 H684","none","#777d76",3);path("M25 110 L64 83 H187 L212 99 H23Z","#69848a");path("M43 110 v68 m143 -71 v72","none","#637575",5);oval(137,120,11,11,"#f8f3df");path("M137 113 v7 l5 2","none",ink,1.5);}
  if(v.setting==="street")path("M0 188 H684 V300 H0Z","#adb7b2","none");
  if(v.setting==="beach")path("M0 138 Q165 131 333 138 T684 133 V169 Q541 153 417 173 T0 178Z","#92bbbc","none");
  if(v.setting==="table"||v.setting==="desk"){rect(0,0,684,300,v.setting==="desk"?"#e6e7db":"#f2e8d4",0,"none");path("M0 111 Q270 107 684 112 V300 H0Z",v.setting==="desk"?"#ddc8a6":"#eadcc0","none");for(const y of [139,213,278])path("M0 "+y+" q130 -3 240 1 t444 1","none","#d5c4a5",1);}
  if(v.setting==="room"){rect(0,0,684,195,"#e0e6dc",0,"none");rect(0,195,684,106,"#ddd0bc",0,"none");rect(46,32,106,77,"#bfd6d5",1,"#8f9f95");path("M99 33 v73 M49 70 h101","none","#e4eadc",4);}
  if(v.weather==="sunny")oval(593,46,20,20,"#e7be6f","none");
  if(["cloudy","snow","rain"].includes(v.weather)){
    for(const x of [94,293,521])path("M"+x+" 50 q-9 -14 7 -17 q6 -18 23 -10 q12 -17 25 2 q20 -3 19 12 q16 11 1 13Z","#d1dbd7","none");
    if(v.weather==="rain"||v.weather==="snow")for(let i=0;i<38;i++){const x=(19+i*73)%681,y=57+(i*31)%70;if(v.weather==="snow")oval(x,y,2,2,"#fffefa","none");else path("M"+x+" "+y+" l-3 8","none","#89a8ad",1.4);}
  }
}
function fruitBowl(root,v,add) {
  const bowl=v.items.find(item=>item.kind==="bowl");
  const fruit=v.items.filter(item=>item!==bowl).sort((a,b)=>sceneY(a.slot)-sceneY(b.slot)||sceneX(a.slot)-sceneX(b.slot));
  const layer=add(root,"g",{"data-kind":"bowl","data-item":bowl.id,"data-slot":bowl.slot});
  add(layer,"title",{},"Fruit bowl");
  const {oval}=pen(layer,add);
  oval(342,266,123,10,"#d3c7ac","none");
  oval(342,160,164,36,"#f2e6cb");
  oval(342,159,153,28,"#cab99c","none");
  const rows=Math.max(1,Math.ceil(fruit.length/6)),perRow=Math.ceil(fruit.length/rows);
  for(let index=0;index<fruit.length;index++){
    const item=fruit[index],row=Math.floor(index/perRow),col=index%perRow;
    const count=Math.min(perRow,fruit.length-row*perRow);
    const spacing=Math.min(79,252/Math.max(1,count-1));
    const scale=Math.min(1.62,Math.max(.64,spacing/55));
    const x=342+(col-(count-1)/2)*spacing;
    const y=186-(rows-row-1)*24-(col%2)*7;
    const g=add(root,"g",{"data-kind":item.kind,"data-item":item.id,"data-slot":item.slot,transform:"translate("+x+" "+y+") scale("+scale+") translate(-50 -70)"});
    add(g,"title",{},objectName(item.kind));glyph(g,add,item.kind,item.color);
  }
  const front=pen(add(root,"g",{"aria-hidden":"true"}),add);
  front.path("M178 160 Q338 222 506 160 C494 222 434 259 366 266 Q343 270 317 265 C245 254 189 215 178 160Z",paint[bowl.color]||"#638d91");
  front.path("M191 177 Q341 231 492 177","none","#dfd6b9",3.5);
  front.path("M216 205 Q238 230 277 241","none","#a7beb3",3);
}

export function sceneSheet(v,{canvas,add}){
  const root=canvas(684,306,v);root.classList.add("scene-sheet");background(root,v,add);
  if(v.arrangement==="fruit-bowl"){fruitBowl(root,v,add);return root;}
  const subjects=v.items.filter(i=>!i.parent);
  let layer=root;
  const paired=v.arrangement==="desk-with-chair";
  if(paired){
    layer=add(root,"g",{transform:"translate(342 153) scale(3.25) translate(-44 -46)"});
  }else if(v.setting==="paper" && v.weather==="clear" && subjects.length && subjects.length<=8){
    const xs=subjects.map(e=>sceneX(e.slot)),ys=subjects.map(e=>sceneY(e.slot));
    const left=Math.min(...xs)-49,right=Math.max(...xs)+52;
    const top=Math.min(...ys)-72,bottom=Math.max(...ys)+7;
    const scale=Math.min(3.35,596/(right-left),250/(bottom-top));
    const side=subjects.length===1?(subjects[0].slot%7-3)*20:0;
    layer=add(root,"g",{transform:"translate("+(342+side)+" 153) scale("+scale+") translate("+(-(left+right)/2)+" "+(-(top+bottom)/2)+")"});
  }
  for(const e of subjects.sort((a,b)=>paired?Number(a.kind==="obj_chair")-Number(b.kind==="obj_chair"):sceneY(a.slot)-sceneY(b.slot))){
    const x=sceneX(e.slot),y=sceneY(e.slot);
    const position=paired?(e.kind==="obj_chair"?"translate(-24 17) scale(.86)":"translate(5 0)"):"translate("+(x-49)+" "+(y-71)+")";
    const g=add(layer,"g",{"data-kind":e.kind,"data-item":e.id,"data-slot":e.slot,transform:position});
    add(g,"title",{},objectName(e.kind));add(g,"ellipse",{cx:50,cy:73,rx:34,ry:3,fill:"#655746",opacity:".12"});
    glyph(g,add,e.kind,e.color);
    const garnish=v.items.find(i=>i.parent===e.id);
    if(garnish){const gg=add(g,"g",{"data-kind":garnish.kind,"data-item":garnish.id,transform:"translate(61 15) scale(.31)"});glyph(gg,add,garnish.kind,garnish.color);}
  }
  return root;
}
