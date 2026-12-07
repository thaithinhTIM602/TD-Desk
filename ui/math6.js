import {ungroupNumbers} from "./grouped-number.js";
// Exact rational arithmetic and a small expression grammar. User input is always parsed as data.
const gcd = (a, b) => (b ? gcd(b, a % b) : a < 0n ? -a : a);
export function rational(n, d = 1n) {
  if (!d) throw Error("Division by zero.");
  const g = gcd(n, d) * (d < 0n ? -1n : 1n);
  return [n / g, d / g];
}
const num = (value) => {
  const token = String(value);
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(token);
  if (
    !m ||
    !(m[2] || m[3]) ||
    token.length > 240 ||
    Math.abs(Number(m[4] || 0)) > 150
  )
    throw Error("Enter a finite decimal.");
  const scale = (m[3] || "").length - Number(m[4] || 0);
  const digits =
    BigInt((m[2] || "0") + (m[3] || "")) * (m[1] === "-" ? -1n : 1n);
  return scale < 0
    ? rational(digits * 10n ** BigInt(-scale))
    : rational(digits, 10n ** BigInt(scale));
};
const rf = ([n, d]) => String(n) + (d === 1n ? "" : "/" + d);
const rn = ([n, d]) => Number(n) / Number(d);
const neg = (a) => [-a[0], a[1]];
function operate(op, a, b) {
  if (op === "+") return rational(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
  if (op === "-") return operate("+", a, neg(b));
  if (op === "*") return rational(a[0] * b[0], a[1] * b[1]);
  if (op === "/") return rational(a[0] * b[1], a[1] * b[0]);
  if (b[1] !== 1n || b[0] > 20n || b[0] < -20n)
    throw Error("For exact powers use a whole exponent from −20 to 20.");
  const k = b[0] < 0n ? -b[0] : b[0];
  return b[0] < 0n
    ? rational(a[1] ** k, a[0] ** k)
    : rational(a[0] ** k, a[1] ** k);
}
export function expr(source) {
  if (/\d\s+[\d.]|\.\s+\d|\d*\.\d*\./.test(String(source)))
    throw Error(
      "Separate numbers with an operator and use one decimal point per number.",
    );
  const s = String(source)
    .toLowerCase()
    .replace(/[−–]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/√/g, "sqrt")
    .replace(/\s/g, "");
  if (!s || s.length > 230) throw Error("Enter a short expression in x.");
  const tok =
    s.match(
      /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|sqrt|sin|cos|exp|ln|abs|x|[()+*/^-]/g,
    ) || [];
  if (tok.join("") !== s || tok.length > 110)
    throw Error("Use numbers, x, arithmetic, ln, sqrt, sin, cos, abs or exp.");
  let p = 0;
  const n = (v) => ({ k: "n", v });
  function atom() {
    const t = tok[p++];
    if (t === "(") {
      const a = sum();
      if (tok[p++] !== ")") throw Error("A parenthesis is missing.");
      return a;
    }
    if (t === "x") return { k: "x" };
    if (/^(ln|sqrt|sin|cos|exp|abs)$/.test(t || "")) {
      if (tok[p++] !== "(")
        throw Error("Put the function argument in parentheses.");
      const a = sum();
      if (tok[p++] !== ")") throw Error("A parenthesis is missing.");
      return { k: t, a };
    }
    if (!t || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/.test(t))
      throw Error("An operand is missing.");
    return n(t);
  }
  function power() {
    let a = atom();
    if (tok[p] === "^") {
      p++;
      a = { k: "^", a, b: unary() };
    }
    return a;
  }
  function unary() {
    if (tok[p] === "-") {
      p++;
      return { k: "neg", a: unary() };
    }
    if (tok[p] === "+") {
      p++;
      return unary();
    }
    return power();
  }
  function mul() {
    let a = unary();
    while (p < tok.length) {
      let k = tok[p];
      if (k === "*" || k === "/") p++;
      else if (/^(x|\(|\d*\.?\d+|ln|sqrt|sin|cos|exp|abs)$/.test(k)) k = "*";
      else break;
      a = { k, a, b: unary() };
    }
    return a;
  }
  function sum() {
    let a = mul();
    while (tok[p] === "+" || tok[p] === "-") {
      const k = tok[p++];
      a = { k, a, b: mul() };
    }
    return a;
  }
  const a = sum();
  if (p !== tok.length)
    throw Error("Check the expression after " + tok[p] + ".");
  return a;
}
export function evaluate(t, x = 0) {
  if (t.k === "x") return x;
  if (t.k === "n") return Number(t.v);
  const a = evaluate(t.a, x);
  if (t.k === "neg") return -a;
  if (!t.b)
    return {
      ln: Math.log,
      sin: Math.sin,
      cos: Math.cos,
      sqrt: Math.sqrt,
      abs: Math.abs,
      exp: Math.exp,
    }[t.k](a);
  const b = evaluate(t.b, x);
  if (t.k === "^" && a < 0 && !Number.isInteger(b)) {
    const e = constantExponent(t.b);
    if (e && e[1] % 2n === 1n) return (e[0] % 2n ? -1 : 1) * (-a) ** b;
  }
  return t.k === "+"
    ? a + b
    : t.k === "-"
      ? a - b
      : t.k === "*"
        ? a * b
        : t.k === "/"
          ? a / b
          : a ** b;
}
function squareRoot(v) {
  if (v < 0n) throw Error("Outside the real domain.");
  if (v < 2n) return v;
  let x = 1n << BigInt(Math.ceil(v.toString(2).length / 2));
  for (;;) {
    const next = (x + v / x) / 2n;
    if (next >= x) break;
    x = next;
  }
  if (x * x !== v) throw Error("This root needs a numerical comparison.");
  return x;
}
function exact(t, x = null, steps = null) {
  if (t.k === "n") return num(t.v);
  if (t.k === "x" && x) return x;
  if (t.k === "neg") return neg(exact(t.a, x, steps));
  if (t.k === "sqrt") {
    const [a, b] = exact(t.a, x, steps);
    return rational(squareRoot(a), squareRoot(b));
  }
  if (!t.b) throw Error("Use numbers and arithmetic for an exact result.");
  const a = exact(t.a, x, steps),
    b = exact(t.b, x, steps),
    result = operate(t.k, a, b);
  if (result.some((n) => String(n).length > 350))
    throw Error("The exact result is too large.");
  if (steps)
    steps.push(
      displayExact(a) +
        " " +
        ({ "*": "×", "/": "÷", "-": "−" }[t.k] || t.k) +
        " " +
        displayExact(b) +
        " = " +
        displayExact(result),
    );
  return result;
}
function constantExponent(t) {
  try {
    return exact(t);
  } catch {
    return null;
  }
}
function displayExact([n, d]) {
  let finite = d;
  while (finite % 2n === 0n) finite /= 2n;
  while (finite % 5n === 0n) finite /= 5n;
  if (finite !== 1n || d === 1n) return rf([n, d]);
  const abs = n < 0n ? -n : n;
  let out = (n < 0n ? "−" : "") + String(abs / d) + ".",
    r = abs % d;
  while (r) {
    r *= 10n;
    out += String(r / d);
    r %= d;
  }
  return out;
}
export function arithmeticReply(q) {
  const normalized = ungroupNumbers(String(q));
  if (normalized === null) return null;
  const input = normalized.replaceAll("**", "^")
    .trim()
    .replace(/^(?:what(?: is|'s|’s)|calculate|compute|solve|evaluate)(?:\s*:\s*|\s+)/i, "")
    .replace(/\?$/, "")
    .trim();
  if (
    !/^[\d.eE\s()+*/^×÷−·²³-]{1,180}$/.test(input) ||
    !/[+*/^×÷−·²³-]/.test(input) ||
    !/[0-9]/.test(input)
  )
    return null;
  const steps = [];
  try {
    const result = displayExact(exact(expr(input), null, steps));
    return (
      result +
      (steps.length > 1
        ? "\n\n" + steps.map((v, i) => i + 1 + ". " + v).join("\n")
        : "")
    );
  } catch (e) {
    return e.message;
  }
}
export const fraction = (s) => rf(exact(expr(s)));
export function rateChange(oldRate, newRate, format=null) {
  const a = num(oldRate), b = num(newRate), change = operate("-", b, a);
  const absolute = change[0] < 0n ? neg(change) : change;
  const percent = a[0] ? operate("*", operate("/", change, a), [100n, 1n]) : null;
  if(format){
    const magnitude=format.magnitude && (!format.direction || Math.sign(Number(change[0]))===format.direction);
    let value=magnitude?absolute:change,unit="percentage points";
    if(format.unit==="bps"){value=operate("*",value,[100n,1n]);unit="basis points";}
    if(format.unit==="relative"){
      if(!percent)return "The relative percentage change is undefined because the starting rate is zero.";
      value=magnitude&&percent[0]<0n?neg(percent):percent;unit="%";
    }
    const printable=displayExact(value);
    if(format.numberOnly)return printable;
    const label=value[0]===value[1] || value[0]===-value[1] ? unit.replace(/points$/u,"point") : unit;
    return printable+(unit==="%"?"":" ")+label+".";
  }
  const points = displayExact(absolute);
  const movement = !change[0] ? "stayed the same" :
    (change[0] > 0n ? "rose" : "fell") + " by " + points + " percentage point" + (absolute[0] === absolute[1] ? "" : "s");
  return "The rate " + movement + ".\n\n1. Difference in rates: " + newRate + "% − " + oldRate + "% = " + displayExact(change) +
    " percentage points.\n2. Relative change: " + (percent ? "(" + newRate + " − " + oldRate + ") ÷ " + oldRate +
      " × 100 = " + displayExact(percent) + "%." + (a[0] < 0n ? " The starting rate is negative, so use percentage points to describe the direction." : "") :
      "undefined because the starting rate is zero.");
}
const cn = (v) => ({ k: "n", v: String(v) }),
  bin = (k, a, b) => ({ k, a, b }),
  fn = (k, a) => ({ k, a });
function deriv(t) {
  if (t.k === "n") return cn(0);
  if (t.k === "x") return cn(1);
  const a = t.a,
    b = t.b,
    u = deriv(a);
  if (t.k === "neg") return fn("neg", u);
  if (!b) {
    if (t.k === "abs")
      throw Error("Absolute value needs a piecewise derivative at its corner.");
    const c = {
      ln: bin("/", cn(1), a),
      sqrt: bin("/", cn(1), bin("*", cn(2), t)),
      sin: fn("cos", a),
      cos: fn("neg", fn("sin", a)),
      exp: t,
    }[t.k];
    return bin("*", c, u);
  }
  const v = deriv(b);
  if (t.k === "+" || t.k === "-") return bin(t.k, u, v);
  if (t.k === "*") return bin("+", bin("*", u, b), bin("*", a, v));
  if (t.k === "/")
    return bin(
      "/",
      bin("-", bin("*", u, b), bin("*", a, v)),
      bin("^", b, cn(2)),
    );
  const exponent = constantExponent(b);
  if (exponent) {
    if (exponent[0] === 0n) return cn(0);
    return bin(
      "*",
      bin(
        "*",
        rationalNode(exponent),
        bin("^", a, rationalNode(operate("-", exponent, [1n, 1n]))),
      ),
      u,
    );
  }
  return bin(
    "*",
    t,
    bin("+", bin("*", v, fn("ln", a)), bin("*", b, bin("/", u, a))),
  );
}
function rationalNode([n, d]) {
  return d === 1n ? cn(n) : bin("/", cn(n), cn(d));
}
function simple(t) {
  if (!t.a) return t;
  const a = simple(t.a),
    b = t.b ? simple(t.b) : null,
    k = t.k;
  if (!b) {
    if (k === "neg" && a.k === "n") return rationalNode(neg(num(a.v)));
    return { ...t, a };
  }
  if (a.k === "n" && b.k === "n") {
    const value = constantExponent({ k, a, b });
    if (value) return rationalNode(value);
  }
  if (k === "*" && (a.v === "0" || b.v === "0")) return cn(0);
  if ((k === "*" && a.v === "1") || (k === "+" && a.v === "0")) return b;
  if (
    (["*", "/", "^"].includes(k) && b.v === "1") ||
    (["+", "-"].includes(k) && b.v === "0")
  )
    return a;
  if (k === "^" && b.v === "0") return cn(1);
  return { k, a, b };
}
export function formula(t) {
  if (t.k === "x") return "x";
  if (t.k === "n") return t.v;
  if (!t.b) return (t.k === "neg" ? "−" : t.k) + "(" + formula(t.a) + ")";
  return "(" + formula(t.a) + " " + t.k + " " + formula(t.b) + ")";
}
const near = (a, b) =>
  Number.isFinite(a) &&
  Number.isFinite(b) &&
  Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const show = (x) =>
  Number.isFinite(x) ? String(Number(x.toPrecision(8))) : "undefined";
function limitations(t) {
  const terms = [];
  function visit(t) {
    if (!t.a) return;
    if (t.k === "ln") terms.push(formula(t.a) + " > 0");
    if (t.k === "sqrt") terms.push(formula(t.a) + " ≥ 0");
    if (t.k === "/") {
      const denominator = constantExponent(t.b);
      if (!denominator || denominator[0] === 0n)
        terms.push(formula(t.b) + " ≠ 0");
    }
    if (t.k === "^") {
      const e = constantExponent(t.b),
        base = formula(t.a);
      if (!e) terms.push(base + " > 0 for the general real-power formula");
      else if (e[1] % 2n === 0n)
        terms.push(base + (e[0] < 0n ? " > 0" : " ≥ 0"));
      else if (e[0] < 0n) terms.push(base + " ≠ 0");
    }
    visit(t.a);
    if (t.b) visit(t.b);
  }
  visit(t);
  return [...new Set(terms)];
}
export function domain(s) {
  return (
    limitations(expr(s)).join(" and ") ||
    "No extra restriction found for this expression."
  );
}
export function derivative(s, samples = [-1, 1, 2]) {
  const t = expr(s),
    d = simple(deriv(t));
  return (
    "Derivative: " +
    formula(d) +
    "\nFunction domain: " +
    domain(s) +
    "\nDerivative formula requires: " +
    ([...new Set([...limitations(t), ...limitations(d)])].join(" and ") ||
      "no additional restriction") +
    "\n" +
    samples
      .map((x) => {
        if (!Number.isFinite(evaluate(t, x)))
          return "x = " + x + ": the original function is undefined here.";
        const h = 1e-5 * Math.max(1, Math.abs(x)),
          v = evaluate(d, x),
          a = (evaluate(t, x + h) - evaluate(t, x - h)) / (2 * h);
        return (
          "x = " +
          x +
          ": formula " +
          show(v) +
          ", numerical slope " +
          show(a) +
          (near(v, a) ? " (agree)" : " (inspect this point)")
        );
      })
      .join("\n")
  );
}
function equation(s) {
  const parts = s.trim().split("=");
  if (parts.length !== 2)
    throw Error("Enter exactly one equals sign in each equation.");
  return parts.map(expr);
}
export function roots(s, candidates) {
  const [left, right] = equation(s);
  return candidates
    .map((raw) => {
      const x = String(raw).trim();
      const parts = x.split("/");
      if (parts.length > 2) throw Error("Enter decimal or fractional candidates, separated by commas.");
      const v = parts.length === 1 ? num(x) : operate("/", num(parts[0].trim()), num(parts[1].trim()));
      let l, r;
      try {
        l = exact(left, v);
        r = exact(right, v);
        return (
          "x = " +
          x +
          ": " +
          rf(l) +
          " versus " +
          rf(r) +
          " · " +
          (l[0] === r[0] && l[1] === r[1]
            ? "satisfies the original"
            : "reject this candidate")
        );
      } catch {
        const a = evaluate(left, rn(v)),
          b = evaluate(right, rn(v));
        if (!Number.isFinite(a) || !Number.isFinite(b))
          return "x = " + x + " is outside the real domain.";
        return (
          "x = " +
          x +
          ": " +
          show(a) +
          " versus " +
          show(b) +
          " · " +
          (near(a, b)
            ? "numerically close; exact equality is unverified"
            : "reject this candidate")
        );
      }
    })
    .join("\n");
}
const zero = [0n, 1n],
  one = [1n, 1n];
function reduced(cs) {
  while (cs.length > 1 && cs.at(-1)[0] === 0n) cs.pop();
  return cs;
}
function poly(t) {
  if (t.k === "n") return [num(t.v)];
  if (t.k === "x") return [zero, one];
  if (t.k === "neg") return poly(t.a).map(neg);
  if (!t.b) throw Error("non-polynomial");
  const a = poly(t.a),
    b = poly(t.b);
  function product(l, r) {
    if (l.length + r.length > 11) throw Error("degree limit");
    const out = Array(l.length + r.length - 1).fill(zero);
    l.forEach((v, i) =>
      r.forEach((w, j) => {
        out[i + j] = operate("+", out[i + j], operate("*", v, w));
      }),
    );
    return reduced(out);
  }
  if (t.k === "+" || t.k === "-")
    return reduced(
      Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
        operate(t.k, a[i] || zero, b[i] || zero),
      ),
    );
  if (t.k === "*") return product(a, b);
  if (t.k === "/" && b.length === 1 && b[0][0])
    return a.map((v) => operate("/", v, b[0]));
  if (
    t.k === "^" &&
    b.length === 1 &&
    b[0][1] === 1n &&
    b[0][0] >= 0n &&
    b[0][0] <= 5n
  ) {
    let out = [one];
    for (let i = 0; i < Number(b[0][0]); i++) out = product(out, a);
    return out;
  }
  throw Error("unsupported polynomial");
}
const derivativeOf = cs => cs.length > 1 ? cs.slice(1).map((c,i)=>operate("*",c,[BigInt(i+1),1n])) : [zero];
const polynomialText = cs => cs.map((c,i)=>{
  if(c[0]===0n)return "";
  const magnitude=rf([c[0]<0n?-c[0]:c[0],c[1]]);
  const coefficient=i && magnitude.includes("/")?"("+magnitude+")":magnitude;
  return (c[0]<0n?" - ":" + ")+(i&&magnitude==="1"?"":coefficient)+(i===0?"":i===1?"x":"x^"+i);
}).reverse().join("").trim().replace(/^\+ /,"").replace(/^- /,"-")||"0";
const antiderivativeOf = cs => [zero,...cs.map((c,i)=>operate("/",c,[BigInt(i+1),1n]))];

// Use the same coefficient arithmetic as the worked-solution checker. Only
// claim a chat question when its whole expression and both limits parse.
export function polynomialReply(question) {
  let q=question.trim();
  const finalOnly=/[.!?]\s*(?:(?:give|return|answer with) (?:only )?(?:the )?(?:number|answer|numerical answer)(?: only)?|(?:number|answer) only)[.!]?$/iu.test(q);
  q=q.replace(/[.!?]\s*(?:(?:give|return|answer with) (?:only )?(?:the )?(?:number|answer|numerical answer)(?: first| only)?|(?:number|answer) only|show (?:the |your )?(?:steps|work))[.!]?$/iu,"").replace(/[?.!]+$/u,"");
  const point=/^(?:for|given|if)\s+f\s*\(x\)\s*=\s*(.+?)\s*[,;]\s*(?:what is|compute|evaluate|find|calculate)\s+f\s*['′]\s*\(([^()]+)\)$/iu.exec(q);
  const integral=/^(?:(?:calculate|evaluate|find|compute|what is)\s+(?:the\s+)?(?:definite\s+)?integral\s+of|integrate)\s+(.+?)(?:\s*d\s*x)?\s+from\s+(?:x\s*=\s*)?([+−\-\d./ ]+)\s+to\s+(?:x\s*=\s*)?([+−\-\d./ ]+)$/iu.exec(q);
  if(!point && !integral)return null;
  const bound=s=>{
    if(!/^[+−\-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*\/\s*[+−\-]?(?:\d+(?:\.\d*)?|\.\d+))?$/.test(s.trim()))throw Error("Unsupported bound");
    return exact(expr(s));
  };
  const at=(cs,x)=>cs.reduceRight((v,c)=>operate("+",operate("*",v,x),c),zero);
  try{
    const coefficients=poly(expr((point||integral)[1]));
    if(point){
      const x=bound(point[2]),d=derivativeOf(coefficients);
      const value=displayExact(at(d,x));
      return finalOnly?value:value+"\n\nf′(x) = "+polynomialText(d)+". Substituting x = "+displayExact(x)+" gives f′("+displayExact(x)+") = "+value+".";
    }
    const lo=bound(integral[2]),hi=bound(integral[3]),anti=antiderivativeOf(coefficients);
    const lower=at(anti,lo),upper=at(anti,hi),value=displayExact(operate("-",upper,lower));
    return finalOnly?value:value+"\n\nUse F(x) = "+polynomialText(anti)+".\nF("+displayExact(hi)+") − F("+displayExact(lo)+") = "+displayExact(upper)+" − ("+displayExact(lower)+") = "+value+".";
  }catch{return null;}
}

// Compare polynomial coefficients exactly; this is independent of numerical sampling.
export function checkPolynomialCalculus(line) {
  const derivativeLine = line.match(/^d\s*\/\s*dx\s*\((.+)\)\s*=\s*(.+)$/i);
  const integralLine = line.match(/^(?:∫|integral (?:of )?)(.+?)\s*d\s*x\s*=\s*(.+)$/i);
  const match = derivativeLine || integralLine;
  if (!match) return null;
  try {
    const given=poly(expr(match[1]));
    const constant=integralLine && /\+\s*C\s*$/.test(match[2]);
    const reported=poly(expr(constant?match[2].replace(/\+\s*C\s*$/,""):match[2]));
    const expected=derivativeLine?derivativeOf(given):given;
    const actual=integralLine?derivativeOf(reported):reported;
    const ok=reduced(expected).map(rf).join(",")===reduced(actual).map(rf).join(",");
    if(ok && integralLine&&!constant)return {ok:false,detail:match[2]+" is one antiderivative. The indefinite integral includes an arbitrary constant, so write "+match[2]+" + C."};
    if(ok)return {ok:true,detail:line};
    const corrected=derivativeLine?polynomialText(expected):polynomialText(antiderivativeOf(given))+" + C";
    return {ok:false,detail:match[0].split("=")[0].trim()+" = "+corrected+". The step gives "+match[2]+"."};
  } catch {return null;}
}
export function firstWrong(lines) {
  const rows = lines
    .split(/\n|→/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rows.length < 2)
    throw Error("Enter one equation or expression per line.");
  const equations = rows[0].includes("=");
  let prior;
  for (const [i, row] of rows.entries()) {
    try {
      const sides = equations ? equation(row) : [expr(row), cn(0)];
      let cs = poly(bin("-", ...sides));
      if (equations) {
        if (cs.length > 2)
          return (
            "Line " +
            (i + 1) +
            " needs a nonlinear check. Substitute candidate roots in the original equation."
          );
        const first = cs.find((v) => v[0] !== 0n);
        if (first) cs = cs.map((v) => operate("/", v, first));
      }
      const key = cs.map(rf).join(",");
      if (prior !== undefined && prior !== key)
        return (
          "First mismatch at line " +
          (i + 1) +
          ": " +
          row +
          "\nHint: compare it with line " +
          i +
          ". " +
          (equations
            ? "Check that you applied the same operation to both sides."
            : "Expand both expressions and compare like terms.")
        );
      prior = key;
    } catch {
      return (
        "I can’t verify line " +
        (i + 1) +
        " with the algebra checker. Enter linear equations or equivalent polynomial expressions."
      );
    }
  }
  return "The supported steps are equivalent, including the last line.";
}
export function weighted(rows) {
  const values = rows.split(/\r?\n/).map(row => row.trim()).filter(Boolean);
  if (!values.length) throw Error("Enter a value and a group size.");
  let totalWeight = zero, products = zero, sum = zero;
  const terms = [];
  for (const row of values) {
    const fields = row.includes(",") ? row.split(",").map(v => v.trim()) : row.split(/\s+/);
    if (fields.length !== 2) throw Error("Enter one value and nonnegative group size per line.");
    const [value, weight] = fields.map(num);
    if (weight[0] < 0n) throw Error("Group sizes must be nonnegative.");
    totalWeight = operate("+", totalWeight, weight);
    products = operate("+", products, operate("*", value, weight));
    sum = operate("+", sum, value);
    terms.push(fields.join("×"));
  }
  if (!totalWeight[0]) throw Error("The group sizes total zero.");
  return (
    "Weighted mean = " +
    terms.join(" + ") +
    " (sum of products), divided by " +
    displayExact(totalWeight) +
    " = " +
    displayExact(operate("/", products, totalWeight)) +
    ".\nUnweighted mean = " +
    displayExact(operate("/", sum, [BigInt(values.length), 1n])) +
    "."
  );
}
export function dimensions(s) {
  const units = {
    usd: [1, 0, 0, 0],
    dollars: [1, 0, 0, 0],
    hours: [0, 1, 0, 0],
    hour: [0, 1, 0, 0],
    h: [0, 1, 0, 0],
    m: [0, 0, 1, 0],
    meters: [0, 0, 1, 0],
    kg: [0, 0, 0, 1],
  };
  const txt = s
    .toLowerCase()
    .replace(/\$/g, " USD ")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\bper\b/g, "/")
    .trim();
  const tok = txt.match(/\d+(?:\.\d+)?|[a-z]+|[*/]/g) || [];
  if (tok.join("") !== txt.replace(/\s/g, "") || !tok.length)
    throw Error("Use numbers, USD, hours, m, kg and × or ÷.");
  const powers = [0, 0, 0, 0];
  let value = 1,
    sign = 1,
    have = false;
  for (const t of tok) {
    if (t === "*" || t === "/") {
      if (!have) throw Error("Missing unit or quantity.");
      sign = t === "/" ? -1 : 1;
      have = false;
      continue;
    }
    if (units[t]) units[t].forEach((v, i) => (powers[i] += sign * v));
    else if (Number.isFinite(Number(t))) value *= Number(t) ** sign;
    else throw Error("Unrecognized unit " + t);
    have = true;
  }
  if (!have || !Number.isFinite(value)) throw Error("Invalid measurement.");
  const labels = ["USD", "hours", "m", "kg"];
  const fmt = (k, i) =>
    labels[i] + (Math.abs(k) === 1 ? "" : "^" + Math.abs(k));
  const above = powers.map((k, i) => (k > 0 ? fmt(k, i) : "")).filter(Boolean),
    below = powers.map((k, i) => (k < 0 ? fmt(k, i) : "")).filter(Boolean);
  return (
    show(value) +
    " " +
    (above.join("·") || "1") +
    (below.length ? "/(" + below.join("·") + ")" : "")
  );
}
export function rangeCalc(s, lo, hi) {
  const lower = num(lo), upper = num(hi);
  const compare = (a, b) => {const delta = a[0]*b[1] - b[0]*a[1]; return delta < 0n ? -1 : delta > 0n ? 1 : 0;};
  if (compare(lower, upper) > 0)
    throw Error("Give a finite lower and upper bound.");
  const p = poly(expr(s));
  if (p.length > 3)
    throw Error(
      "Use a constant, linear or quadratic expression for a verified range.",
    );
  const xs = compare(lower, upper) === 0 ? [lower] : [lower, upper];
  if (p[2]) {
    const vertex = operate("/", neg(p[1]), operate("*", [2n, 1n], p[2]));
    if (compare(lower, vertex) < 0 && compare(vertex, upper) < 0) xs.push(vertex);
  }
  const ys = xs.map(x => p.reduceRight((v, coef) => operate("+", operate("*", v, x), coef), zero));
  const sorted = [...ys].sort(compare);
  return (
    "Verified range: " +
    displayExact(sorted[0]) +
    " to " +
    displayExact(sorted.at(-1)) +
    ".\nChecked " +
    xs.map((x, i) => "x = " + displayExact(x) + " → " + displayExact(ys[i])).join(", ") +
    "."
  );
}
