import {fraction, checkPolynomialCalculus} from "./math6.js";
import {simpleArithmetic} from "./quick-math.js";
import {checkedWordMath} from "./word-math.js";

function mathText(text) {
  return text.trim().replace(/^\s*(?:[-•]\s+|(?:step\s+)?\d+[.):]\s+)/i, "")
    .replace(/\*\*|\\\(|\\\)|\\\[|\\\]|\x60/g, "").replace(/\\times\b/g,"×").replace(/\\div\b/g,"÷")
    .replace(/\\frac\{(-?\d+)\}\{(-?\d+)\}/g,"($1/$2)").replace(/^\$(.*)\$$/,"$1").replace(/[.!]$/, "").trim();
}
function exact(side) {
  if (!/^[\d\s.eE+*/×÷−–^()²³·-]+$/u.test(side) || !/\d/.test(side)) return null;
  try { return fraction(side); } catch { return null; }
}
const smallWords="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const tens="twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const spoken=new RegExp("\\b("+tens.join("|")+")(?:[- ]("+smallWords.slice(1,10).join("|")+"))?\\b|\\b("+smallWords.join("|")+")\\b","gi");
const numberWord=s=>s.replace(spoken,(_,ten,unit,small)=>String(ten?(tens.indexOf(ten.toLowerCase())+2)*10+(unit?smallWords.indexOf(unit.toLowerCase()):0):smallWords.indexOf(small.toLowerCase())));
const finalCue=/\b(?:therefore|thus|hence|so[, ]|which means|in (?:total|conclusion)|(?:final )?(?:answer|result|total) (?:is|equals)|now (?:has|have)|that gives|this gives)\b/i;
function narrativeNumber(line){
  const text=numberWord(line).replace(/(?<=\d),(?=\d{3}\b)/g,"");
  const numbers=text.match(/(?<![\w.])[+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*\d+)?%?(?![\w.])/g)||[];
  return numbers.length===1 ? numbers[0].replace("−","-") : null;
}
function wholeQuestion(q){
  const native=simpleArithmetic(q)||checkedWordMath(q);
  if(!native)return null;
  const result=String(native.value??native.answer).trim();
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:\/\d+)?%?$/.test(result)?result:null;
}
export function workedCheck(turn) {
  const results=[], prose=[], valuesSeen=[];
  let good=0,wrong=0,unknown=0;
  const answer=String(turn.answer||""), question=turn.question||"", expected=wholeQuestion(question);
  const lines=answer.split(/\r?\n/);
  for (const [i,raw] of lines.entries()) {
    for(const part of raw.split(/;|\s+and\s+(?=[(+-]?\d)|(?<=[.!?])\s+(?=[A-Z\d])|\s+→\s+/u)){
      const line=mathText(part);if(!line)continue;
      const label="Line "+(i+1)+" · ";
      if(!/[=≈∫∑]|\b(?:derivative|integral)\s+(?:is|equals)\b/i.test(line)){
        if(narrativeNumber(line)!==null||finalCue.test(line))prose.push({label,line,last:i===lines.length-1});
        continue;
      }
      const expression=line.replace(/^[\p{L}][\p{L} ]{0,50}:\s*/u,"");
      const calculus=checkPolynomialCalculus(expression);
      if(calculus){if(calculus.ok)good++;else wrong++;results.push(label+(calculus.ok?"Correct: ":"Correction: ")+calculus.detail);continue;}
      const sides=expression.split("=").map(s=>s.trim()), values=sides.map(exact);
      if(values.length<2||values.some(v=>v===null)){
        unknown++;results.push(label+"Unverified: "+line);
      }else if(values.every(v=>v===values[0])){
        good++;valuesSeen.push(values[0]);results.push(label+"Correct: "+expression);
      }else{
        wrong++;const ix=values.findIndex(v=>v!==values[0]);
        results.push(label+"Correction: "+sides[0]+" = "+values[0]+". The step gives "+sides[ix]+".");
      }
    }
  }
  if(!results.length&&!expected)return "";
  for(const {line,label,last} of prose){
    if(!last&&!finalCue.test(line))continue;
    const number=narrativeNumber(line);
    if(number===null){unknown++;results.push(label+"Unverified conclusion: "+line);continue;}
    const plain=mathText(line)===number, normalize=n=>n.endsWith("%")?n:(exact(n)??n);
    if(expected && (plain||last||finalCue.test(line))){
      if(normalize(number)===normalize(expected)){good++;results.push(label+"The conclusion matches the answer from the question: "+expected+".");}
      else{wrong++;results.push(label+"Correction: the conclusion gives "+number+", while the question gives "+expected+".");}
    }else{
      const shown=valuesSeen.at(-1);
      const simpleUnit=/\b(?:percent|per\b|percentage|rate|round|approx|about|remaining years?|hours?|minutes?|seconds?|kilograms?|grams?|miles?|feet|meters?)|%/i.test(line);
      if(finalCue.test(line)&&shown&&!simpleUnit&&normalize(number)!==shown){
        unknown++;results.push(label+"Conclusion conflicts with the displayed work: the final calculation gives "+shown+", but the conclusion gives "+number+". Check the setup and units.");
      }else{
        unknown++;results.push(label+"Unverified conclusion: "+line+". The equations alone do not establish the answer to the question.");
      }
    }
  }
  if(expected)results.unshift("Recalculated from your question: "+question.trim().replace(/[?.!]+$/u,"")+" → "+expected+".");
  if(good+wrong+unknown)results.unshift("Math check: "+good+" correct, "+wrong+" incorrect, "+unknown+" unverified.");
  return results.join("\n");
}
