// These phrases describe the arrangement of named objects. Unrecognized details
// stay in the request so a simple drawing cannot silently discard them.
const rowWording = /\b(?:in (?:a |one |a single |one single |a horizontal )row|in (?:a |one |a single )line|in a horizontal line|lined up|from left to right)\b/g;
const sharedFrame = /\b(?:(?:both |all )?together|side[ -]by[ -]side|(?:next to|beside|alongside) (?:each other|one another)|one (?:next to|beside) the other|(?:both |all )?in (?:one|the same|a single) (?:image|picture|drawing|illustration|frame|scene))\b/g;

export function composition(raw) {
  let clustered=/\b(?:beside|next to|alongside)\b/.test(raw), singleRow=false;
  const text=raw
    .replace(rowWording,()=>{clustered=true;singleRow=true;return " ";})
    .replace(sharedFrame,()=>{clustered=true;return " ";})
    .replace(/\b(?:a |a simple )?still[ -]life (?:picture |drawing |illustration )?of\b/g," ");
  return {text,clustered,singleRow};
}

// Slots are persisted so moving, saving, exporting and reopening reproduce the same drawing.
export function centerObjects(items, singleRow=false) {
  const count=items.length;
  if(count>7 && singleRow)return "A single row fits seven objects. Ask for up to seven or use two or three rows.";
  if(!count || count>21 || items.some(item=>item.parent))return "Only separate objects can be placed in rows.";
  const rows=Math.ceil(count/7);
  const order=rows===1?[0]:rows===2?[2,0]:[2,0,1];
  let start=0;
  for(const [index,row] of order.entries()){
    const remaining=count-start;
    const n=Math.ceil(remaining/(rows-index));
    const first=Math.floor((7-n)/2);
    for(let j=0;j<n;j++)items[start+j].slot=row*7+first+j;
    start+=n;
  }
  return "";
}
