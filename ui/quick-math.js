// Parse only whole, self-contained requests. Use integer fractions throughout.
const digits="[+-]?(?:(?:\\d{1,3}(?:,\\d{3}){1,5}|\\d{1,20})(?:\\.\\d{1,15})?|\\.\\d{1,15})";
const number="("+digits+")", expression=new RegExp("^"+number+"\\s*([+*/×·÷−-])\\s*"+number+"$");
const part=new RegExp("^"+number+"\\s*(?:%|percent(?:age)?)\\s+of\\s+"+number+"$","i");
const change=new RegExp("^(?:the )?(?:percent(?:age)? change)\\s+from\\s+"+number+"\\s+(?:(down|up)\\s+)?to\\s+"+number+"$","i");
function fraction(text){
 const [whole,decimal=""]=text.replaceAll(",","").replace(/^[+-]/,"").split(".");
 return [BigInt((whole||"0")+decimal)*(text.startsWith("-")?-1n:1n),10n**BigInt(decimal.length)];
}
function format(a,b){
 if(b===0n)return "Undefined (division by zero).";
 if(!a)return "0";
 const sign=(a<0n)!==(b<0n)?"-":"";
 a=a<0n?-a:a;b=b<0n?-b:b;
 let x=a,y=b;while(y){[x,y]=[y,x%y];}
 a/=x;b/=x;if(b===1n)return sign+a;
 let finite=b;while(finite%2n===0n)finite/=2n;while(finite%5n===0n)finite/=5n;
 if(finite!==1n)return sign+a+"/"+b;
 let out=sign+a/b+".",rem=a%b;
 while(rem){rem*=10n;out+=rem/b;rem%=b;}return out;
}
export function simpleArithmetic(question){
 const s=question.trim().replace(/^(?:what(?: is|'s|’s)|calculate|compute)\s+/i,"").replace(/\s*\?$/,"").replaceAll("−","-");
 let m=expression.exec(s);
 if(m){const [a,b]=fraction(m[1]),[c,d]=fraction(m[3]);let answer;
  switch(m[2]){case "+":answer=format(a*d+c*b,b*d);break;case "-":answer=format(a*d-c*b,b*d);break;case "*":case "×":case "·":answer=format(a*c,b*d);break;default:answer=format(a*d,b*c);}
  return {answer};
 }
 m=part.exec(s);if(m){const [a,b]=fraction(m[1]),[c,d]=fraction(m[2]);return {answer:format(a*c,b*d*100n)};}
 m=change.exec(s);if(m){const [a,b]=fraction(m[1]),[c,d]=fraction(m[3]);if(!a)return {answer:"Percentage change is undefined because the starting value is zero."};
  if(a<0n || (m[2]?.toLowerCase()==="down" && c*b>=a*d) || (m[2]?.toLowerCase()==="up" && c*b<=a*d))return null;return {answer:format((c*b-a*d)*100n,a*d)+"%"};}
 return null;
}
