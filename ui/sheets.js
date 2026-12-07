import {downloadFile, safeStem} from "./exports.js";
import {runReader} from "./office.js";

const moneyNumber = new Intl.NumberFormat("en-US",{maximumSignificantDigits:14});
function position(ref) {
  const m=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i.exec(ref);
  if (!m) throw Error("Enter a cell or range such as B2:B12.");
  const col = [...m[1].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
  const row=Number(m[2]);
  if(col>16384 || row>1048576) throw Error("The cell address is outside Excel’s worksheet.");
  return {col,row,letters:m[1].toUpperCase()};
}
function column(n) {
  let s="";
  while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}
  return s;
}
function sheetRef(name) {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : "'"+name.replaceAll("'","''")+"'";
}

export function sheetBlocks(sheets) {
  const blocks=[];
  for(const sheet of sheets) {
    let group=null, headerRow=0;
    const headers=new Map(), name=sheetRef(sheet.name);
    function flush() {
      if(!group) return;
      const first=column(group.left)+group.top, last=column(group.right)+group.bottom;
      blocks.push({anchor:name+"!"+first+(last===first?"":":"+last),text:group.items.join("\n")});
      group=null;
    }
    for(const cell of sheet.cells) {
      const {col,row}=position(cell.ref);
      if (!headerRow) headerRow=row;
      if (row===headerRow && cell.n==null && !cell.formula) headers.set(col,cell.display.slice(0,80));
      const header=row>headerRow ? headers.get(col) : "";
      const entry=cell.ref+(header?" ("+header+")":"")+" = "+cell.display+(cell.formula?" [formula "+cell.formula+"]":"");
      if (group && (group.length+entry.length>415 || row>group.bottom+1)) flush();
      if (!group) group={top:row,bottom:row,left:col,right:col,items:[],length:0};
      group.bottom=row;group.left=Math.min(group.left,col);group.right=Math.max(group.right,col);
      group.items.push(entry);group.length+=entry.length+1;
    }
    flush();
  }
  return blocks;
}
export function inspectRange(sheet, range) {
  const parts=range.trim().split(":");if(parts.length>2) throw Error("Enter one continuous range, such as B2:B12.");
  const a=position(parts[0].trim()),b=position((parts[1]??parts[0]).trim());
  const minRow=Math.min(a.row,b.row),maxRow=Math.max(a.row,b.row),minCol=Math.min(a.col,b.col),maxCol=Math.max(a.col,b.col);
  const start=column(minCol)+minRow,end=column(maxCol)+maxRow;
  const ref=sheetRef(sheet.name)+"!"+start+(start===end?"":":"+end);
  let count=0,cells=0,sum=0,correction=0,min=Infinity,max=-Infinity,issues=0;
  const preview=[],problemRefs=[],selected=[];
  for(const cell of sheet.cells){
    const p=position(cell.ref);
    if(p.row<minRow||p.row>maxRow||p.col<minCol||p.col>maxCol) continue;
    cells++;selected.push(cell);
    if(preview.length<12) preview.push(cell.ref+"  "+cell.display+(cell.formula?"  ("+cell.formula+")":""));
    if(cell.issue){issues++;if(problemRefs.length<6)problemRefs.push(cell.ref);continue;}
    if(!Number.isFinite(cell.n)) continue;
    const x=cell.n,t=sum+x;
    correction+=Math.abs(sum)>=Math.abs(x)?(sum-t)+x:(x-t)+sum;sum=t;
    min=Math.min(min,x);max=Math.max(max,x);count++;
  }
  const total=sum+correction;
  let summary;
  if(issues) summary="Totals unavailable. "+issues+" cell"+(issues===1?" has":"s have")+" an error or a formula without a saved result ("+problemRefs.join(", ")+"). Recalculate and save the workbook, then import it again.";
  else if(!count) summary=cells?"This range contains no numeric values.":"This range contains no saved cells.";
  else if(!Number.isFinite(total)) summary="The total exceeds the calculator’s number range.";
  else summary=count+" numeric "+(count===1?"cell":"cells")+" · Sum "+moneyNumber.format(total)+" · Average "+moneyNumber.format(total/count)+" · Min "+moneyNumber.format(min)+" · Max "+moneyNumber.format(max);
  return {ref,summary,preview,cells,count,issues,total,min,max,selected};
}
export function workbookPanel(docs, send) {
  const by=id=>document.getElementById(id);
  const panel=by("workbook-tools"),books=by("book-select"),sheets=by("sheet-select"),range=by("sheet-range");
  const output=by("sheet-output"),use=by("use-range");
  const save=by("save-range");
  let report="",exportData=null;
  const clear=()=>{report="";exportData=null;output.replaceChildren();use.hidden=true;save.hidden=true;};
  const activeBook=()=>docs.find(d=>d.name===books.value && d.sheets?.length);
  function fillSheets(preferred) {
    const data=activeBook()?.sheets || [];
    sheets.replaceChildren(...data.map(s=>new Option(s.name+(s.hidden?" (hidden)":""),s.name)));
    if(data.some(s=>s.name===preferred)) sheets.value=preferred;
    clear();
  }
  books.onchange=()=>fillSheets("");sheets.onchange=clear;range.oninput=clear;
  by("sheet-form").onsubmit=e=>{
    e.preventDefault();clear();
    const book=activeBook(), sheet=book?.sheets.find(s=>s.name===sheets.value);
    if (!sheet) return;
    try {
      const data=inspectRange(sheet,range.value);
      exportData={book:book.name,sheet:sheet.name,result:data};save.hidden=false;
      const heading=document.createElement("strong");heading.textContent=data.ref;
      const summary=document.createElement("p");summary.textContent=data.summary;
      const excerpt=document.createElement("pre");excerpt.textContent=data.preview.join("\n");
      output.append(heading,summary);
      if(data.preview.length)output.append(excerpt);
      const tail=data.cells>data.preview.length?"Showing "+data.preview.length+" of "+data.cells+" populated cells.":"";
      if(tail){const detail=document.createElement("small");detail.textContent=tail;output.append(detail);}
      report=[book.name+" · "+data.ref,data.summary,...data.preview,tail].filter(Boolean).join("\n");use.hidden=false;
    }catch(err){output.textContent=err.message;}
  };
  save.onclick=async()=>{
    if(!exportData)return;
    const current=exportData;save.disabled=true;
    try {
      const bytes=await runReader("/sheet-export.js",current,new AbortController().signal);
      downloadFile(bytes,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","TD "+safeStem(current.book.replace(/\.[^.]+$/,"")+" "+current.result.ref)+".xlsx");
    }catch(err){output.textContent=err.message;}
    finally{save.disabled=false;}
  };
  use.onclick=()=>{if(report)send("Explain these figures from my spreadsheet.\n\n"+report);};
  return () => {
    const beforeBook=books.value,beforeSheet=sheets.value;
    const available=docs.filter(d=>d.sheets?.length);
    books.replaceChildren(...available.map(d=>new Option(d.name,d.name)));
    if(available.some(d=>d.name===beforeBook))books.value=beforeBook;
    panel.hidden=!available.length;
    fillSheets(books.value===beforeBook?beforeSheet:"");
  };
}
