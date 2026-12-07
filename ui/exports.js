import {zipSync,strToU8} from "/vendor/office/fflate.mjs";

export function downloadFile(bytes, type, filename) {
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  const a=document.createElement("a");a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
export function safeStem(value) {
  return (value || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g," ").replace(/\s+/g," ").trim().slice(0,64).replace(/[ .]+$/,"") || "Answer";
}
function escapeXML(value) {
  return String(value).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,"")
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
function para(text,style="Normal",literal=false) {
  const pieces=literal?[text]:text.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/u);
  const runs=pieces.map(piece=>{
    const bold=!literal && piece.startsWith("**") && piece.endsWith("**") && piece.length>4;
    const code=!literal && piece.startsWith("\x60") && piece.endsWith("\x60") && piece.length>2;
    const content=bold?piece.slice(2,-2):code?piece.slice(1,-1):piece;
    return "<w:r>"+(bold?"<w:rPr><w:b/></w:rPr>":"")+'<w:t xml:space="preserve">'+escapeXML(content)+"</w:t></w:r>";
  }).join("");
  return '<w:p><w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>'+runs+"</w:p>";
}
export function saveWord(answer, question, sources, imageName, changes=null) {
  const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const R="http://schemas.openxmlformats.org/package/2006/relationships";
  const O="http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const body=[];let code=false;
  if(changes){let id=0;const date=new Date().toISOString();const runs=changes.map(p=>{const tag=p.kind==="del"?"w:delText":"w:t";const text=p.text.replace(/\r\n?/g,"\n").split("\n").map(t=>"<"+tag+' xml:space="preserve">'+escapeXML(t)+"</"+tag+">").join("<w:br/>");const r="<w:r>"+text+"</w:r>";return p.kind==="same"?r:"<w:"+p.kind+' w:id="'+(++id)+'" w:author="TD Desk" w:date="'+date+'">'+r+"</w:"+p.kind+">"});body.push("<w:p>"+runs.join("")+"</w:p>")}
  else for(const line of answer.replace(/\r\n?/g,"\n").split("\n")){
    if(/^\s*\x60{3}/.test(line)){code=!code;continue;}
    if(code){body.push(para(line,"Code",true));continue;}
    const h=/^\s*#{1,6}\s+(.*)/u.exec(line);
    if(h)body.push(para(h[1],"Heading1"));
    else if(line.trim())body.push(para(line.replace(/^\s*[-*]\s+/u,"• ")));
  }
  if(sources.length || imageName){
    body.push(para(sources.length?"Source passages":"Source","Heading1"));
    if(imageName)body.push(para("Attached image: "+imageName,"Source",true));
    for(const [i,source] of sources.entries()){
      body.push(para("["+(i+1)+"] "+source.location,"Source"));
      body.push(para(source.text,"Normal",true));
    }
  }
  const fonts='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>';
  const styles='<w:styles xmlns:w="'+W+'"><w:docDefaults><w:rPrDefault><w:rPr>'+fonts+'<w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>'+
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="100"/></w:pPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Source"><w:name w:val="Source"/><w:basedOn w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr></w:style></w:styles>';
  const parts={
    "[Content_Types].xml":'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    "_rels/.rels":'<Relationships xmlns="'+R+'"><Relationship Id="doc" Type="'+O+'officeDocument" Target="word/document.xml"/></Relationships>',
    "word/_rels/document.xml.rels":'<Relationships xmlns="'+R+'"><Relationship Id="styles" Type="'+O+'styles" Target="styles.xml"/></Relationships>',
    "word/document.xml":'<w:document xmlns:w="'+W+'"><w:body>'+body.join("")+'<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>',
    "word/styles.xml":styles
  };
  const zipped=zipSync(Object.fromEntries(Object.entries(parts).map(([name,xml])=>[name,strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml)])),{level:3});
  downloadFile(zipped,"application/vnd.openxmlformats-officedocument.wordprocessingml.document","TD "+safeStem(question)+".docx");
}
