export const maxSceneActors = 12;

const roles = [
  ["Mother", "mother mothers mom moms mum mums mama mamas"],
  ["Father", "father fathers dad dads papa papas"],
  ["Parent", "parent parents"], ["Grandparent", "grandparent grandparents"],
  ["Grandmother", "grandmother grandmothers grandma grandmas"],
  ["Grandfather", "grandfather grandfathers grandpa grandpas"],
  ["Boy", "boy boys"], ["Girl", "girl girls"], ["Son", "son sons"], ["Daughter", "daughter daughters"],
  ["Child", "child children kid kids"], ["Baby", "baby babies infant infants"], ["Toddler", "toddler toddlers"],
  ["Teen", "teen teens teenager teenagers"], ["Adult", "adult adults"], ["Woman", "woman women"], ["Man", "man men"],
  ["Aunt", "aunt aunts auntie aunties"], ["Uncle", "uncle uncles"], ["Cousin", "cousin cousins"],
  ["Sibling", "sibling siblings"], ["Sister", "sister sisters"], ["Brother", "brother brothers"],
  ["Person", "person persons people"], ["Friend", "friend friends"], ["Student", "student students"],
  ["Classmate", "classmate classmates"], ["Teacher", "teacher teachers"], ["Member", "member members"]
];
const byWord = new Map();
for (const [label, words] of roles) {
  for (const word of words.split(" ")) byWord.set(word, label);
}
const rolePattern = [...byWord.keys()].sort((a,b) => b.length-a.length).join("|");
const roleWord = new RegExp("\\b(?:" + rolePattern + "|family)\\b", "i");
const numberWords = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const numberPattern = new RegExp("\\b(?:" + numberWords.join("|") + ")\\b", "g");
const visualNoun = /\b(?:drawing|illustration|portraits?|picture|sketch|stick[- ]figures?)\b/i;
const analyticSubject = /\b(?:family trees?|tree of (?:my |our |the )?family|genealogy|ancestry|lineage|pedigree|hierarchy|maps?|diagrams?|graphs?|charts?|curves?|equations?|functions?|distributions?|timeline|flowcharts?|family (?:structure|relationships?|budget|expenses|income)|family of (?:languages|instruments|species|plants)|probability|how|why)\b/i;
const noTree = /[, ]*\b(?:not|no|instead of|rather than)\s+(?:a |the )?(?:family tree|concept map|diagram)\b/gi;

const poseWords = {
  stand:"stand stands standing", walk:"walk walks walking", run:"run runs running sprint sprints sprinting",
  sit:"sit sits sitting seated", point:"point points pointing", think:"think thinks thinking",
  offer:"give gives giving offer offers offering", receive:"receive receives receiving",
  carry:"carry carries carrying", reach:"reach reaches reaching", jump:"jump jumps jumping",
  wave:"wave waves waving", push:"push pushes pushing", read:"read reads reading",
  celebrate:"celebrate celebrates celebrating"
};
const poseByWord = new Map();
for(const [pose, words] of Object.entries(poseWords)){
  for(const word of words.split(" "))poseByWord.set(word,pose);
}
poseByWord.set("holding out","receive");
export const poseForAction = word => poseByWord.get(word);
const quantityWord = "a|an|both|all|\\d+|" + numberWords.join("|");
const subject = "(?:(?:the|their|our|my)\\s+)?(?:(?:" + quantityWord + ")\\s+)?(?:" + rolePattern + ")(?:\\s+#?\\d+)?\\b";
const poseClause = new RegExp("\\b("+subject+"(?:\\s+and\\s+"+subject+")*)\\s+(?:(?:is|are|both|all|should be|must be)\\s+)*("+[...poseByWord.keys()].join("|")+")\\b","gi");
const roleAtEnd = new RegExp("\\b("+rolePattern+")(?:\\s+#?(\\d+))?$","i");
const plural = word => word.endsWith("s") || ["people","children","men","women"].includes(word);
const childRoles = new Set(["Child","Boy","Girl","Son","Daughter","Baby","Toddler","Teen"]);
function matchesRole(role, actual) {
  return role === actual || role === "Parent" && ["Father","Mother"].includes(actual) ||
    role === "Child" && childRoles.has(actual);
}

// Only apply an unambiguous role and action to an identified actor. A saved
// panel remains editable. A sequence can assign different poses across panels.
export function applyExplicitPoses(scene, question) {
  if(!question || scene.layout!=="stick" || scene.panels.length!==1 ||
    /\b(?:then|before|after|instead of|rather than|without|except|never|not|don't|don’t)\b/i.test(question))return scene;
  const actors=scene.panels[0].actors, choices=actors.map(()=>new Set());
  const labels=actors.map(a=>roleAtEnd.exec(a.name.toLowerCase()));
  for(const clause of question.toLowerCase().matchAll(poseClause)){
    for(const phrase of clause[1].split(/\s+and\s+/)){
      const [,word,id]=roleAtEnd.exec(phrase);
      const role=byWord.get(word);
      const matches=labels.flatMap((label,i)=>label&&matchesRole(role,byWord.get(label[1]))&&(!id||id===label[2])?[i]:[]);
      const specified=phrase.replace(/^(?:the|their|our|my)\s+/,"").replace(numberPattern,w=>String(numberWords.indexOf(w))).match(/^(\d+|a|an|both)\s+/);
      const quantity=specified?.[1];
      const count=quantity===undefined?null:quantity==="both"?2:quantity==="a"||quantity==="an"?1:Number(quantity);
      if(count!==null&&count!==matches.length || !id&&!plural(word)&&matches.length!==1)continue;
      for(const i of matches)choices[i].add(poseForAction(clause[2]));
    }
  }
  for(const [i,actions] of choices.entries())if(actions.size===1)actors[i].pose=[...actions][0];
  return scene;
}

export function peopleSceneIntent(question, requireDrawingVerb = false) {
  const q = question.replace(noTree, "");
  if ((!roleWord.test(q) && !/\bgroup portrait\b/i.test(q)) || analyticSubject.test(q)) return false;
  if (/\b(?:draw|sketch|illustrate|depict)\b/i.test(q)) return true;
  if (visualNoun.test(q) && (/^\s*(?:(?:a|an|the|my|our)\s+)?(?:family |group )?(?:portrait|picture|drawing|illustration|stick[- ]figures?)\b/i.test(q) ||
      /\b(?:show|create|make|generate|give|want|like)\b/i.test(q))) return true;
  if (/\b(?:show|create|make|generate)\s+(?:me\s+)?(?:a |my |our |the )?(?:family|group)\s+(?:of|portrait)\b/i.test(q)) return true;
  return !requireDrawingVerb && (/^(?:a |my |our |the )?(?:family|group)\s+(?:of|portrait|with)\b/i.test(q.trim()) || groupPortrait(q) !== null);
}

export function redrawPeople(question) {
  const q = question.replace(noTree, "").trim().replace(/[.!?]+$/, "");
  return /^(?:actually[, ]+)?(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:draw|redraw|illustrate|sketch|show)\s+(?:me\s+)?(?:it|them|that|the family|the same people)(?:\s+(?:together|as (?:people|stick[- ]figures|a (?:drawing|picture|portrait))))?(?:\s+instead)?$/i.test(q);
}

function countQuestion(text) {
  return {layout:"clarify", title:"How many people should I draw?", summary:"", takeaway:text, series:[], marks:[]};
}

// Render only when the whole description is accounted for. Names, scenes,
// reference images and other creative directions belong to the scene planner.
export function groupPortrait(question) {
  let body = question.toLowerCase().replace(noTree, "").trim().replace(/[.!?]+$/, "")
    .replace(/\b(?:in (?:a )?stick[- ](?:figure|drawing) style|as stick[- ]figures?)\b/g, "")
    .replace(/^(?:now[, ]+)?(?:please[, ]+)?(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/, "")
    .replace(/^(?:draw|sketch|illustrate|depict|show|make|create|generate|give)\s+(?:me\s+)?/, "")
    .replace(/^(?:(?:a|an|the)\s+)?(?:stick[- ]figure\s+)?(?:group portrait|portrait|drawing|picture|illustration|sketch)\s+of\s+/, "")
    .replace(numberPattern, word => String(numberWords.indexOf(word))).trim();
  let pose = "", collective = false;
  body = body.replace(/[, ]+\b(?:(all|both)\s+)?(standing(?: together| side by side| in a row)?|side by side|waving(?: together)?|together)\s*$/, (_, groupWord, action) => {
    collective = !!groupWord || /\btogether|side by side|in a row/.test(action);
    pose = action.startsWith("waving") ? "wave" : action === "together" ? "" : "stand";
    return "";
  });
  if(pose && !collective && /[,;:]|\b(?:with|and|including|consisting of)\b/.test(body))return null;
  const group = /^(?:(?:a|our|my|the)\s+)?(family|group)\b(?:\s+portrait)?/.exec(body);
  if (group) body = body.slice(group[0].length).trim().replace(/^of\s+/, "");
  let total;
  if (group) {
    const stated = /^(\d+)(?:\s+(?:family members?|members?|people|persons?))?(?=\s*(?:$|[,:;(\-]|\b(?:with|including|consisting of|made up of)\b))/.exec(body);
    if (stated) {
      total = Number(stated[1]);
      body = body.slice(stated[0].length).trim();
    }
  }
  const exhaustive = /\b(?:consisting of|made up of)\b/.test(body);
  body = body.replace(/^[,:(;\s-]*(?:(?:with|including|consisting of|made up of)\s+)?/, "").replace(/[)\s,.]+$/, "");
  if (!body && total === undefined) return null;
  const counts = new Map();
  for (const part of body ? body.split(/\s*(?:,\s*(?:and\s+)?|;|&|\band\b|\bplus\b|\bwith\b)\s*/) : []) {
    const match = /^(?:(\d+|a|an|the)\s+)?([a-z]+)$/.exec(part);
    if (!match || !byWord.has(match[2])) return null;
    const word = match[2], role = byWord.get(word);
    if (!match[1] && plural(word)) return null;
    const count = !match[1] || ["a","an","the"].includes(match[1]) ? 1 : Number(match[1]);
    counts.set(role, (counts.get(role) || 0) + count);
  }
  const described = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const size = total ?? described;
  if (size < 1 || size > maxSceneActors || described > maxSceneActors) {
    return countQuestion("I can fit 1 to " + maxSceneActors + " people in one scene. How many would you like in this portrait?");
  }
  if (described > size || (exhaustive && described !== size)) {
    return countQuestion("You asked for " + size + " people, and the listed roles add up to " + described + ". Which should I use?");
  }
  const family = group?.[1] === "family";
  if (described < size) {
    const label = family ? "Family member" : "Person";
    counts.set(label, (counts.get(label) || 0) + size - described);
  }
  const actors = [];
  for (const [role, count] of counts) {
    for (let index = 0; index < count; index++) {
      const i = actors.length;
      actors.push({name:role + (count > 1 ? " " + (index + 1) : ""),
        pose:pose || (i % 3 === 0 ? "wave" : "stand"), facing:i < size / 2 ? "right" : "left"});
    }
  }
  const countLabel = numberWords[size][0].toUpperCase() + numberWords[size].slice(1);
  const caption = size === 1 ? actors[0].name : countLabel + (family ? " family members together." : " people together.");
  return {layout:"stick", title:family ? "Family portrait" : size === 1 ? "Portrait" : "Group portrait",
    summary:"", panels:[{caption,actors,prop:"none",motion:"none"}],takeaway:""};
}
