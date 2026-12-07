// Explicitly comparing course material with a public release authorizes both local sources.
export function publicComparison(question) {
  const q = String(question || "");
  if (
    !/\b(?:notes?|readings?|lectures?|slides?|textbook|my file|handout|[\w -]+\.(?:pdf|txt|docx))\b/i.test(
      q,
    )
  )
    return "";
  if (
    /\b(?:only|solely|exclusively)\s+(?:(?:use|using|from|on|in|with|consult|cite|rely on)\s+)*(?:(?:my|the|this|these|course)\s+)*(?:notes?|readings?|slides?|files?|document|handout|textbook)|\b(?:without|ignore|exclude|no)\s+(?:(?:using|any|the)\s+)*(?:public|outside|external|news)\b/i.test(
      q,
    )
  )
    return "";
  if (
    !/\b(?:compare|contrast|against|alongside|using both|use both|combine|cross.check|fact.check|relate|connect|check (?:them|my notes))\b/i.test(
      q,
    )
  )
    return "";
  const p = q.match(
    /\b(?:against|alongside|versus|with|to|and)\s+((?:the |a |an )?(?:(?:most |very )?(?:latest|current|recent|new|saved|official|public)|(?:U\.?S\.? |UK |euro area )?(?:CPI|GDP|inflation)|World Bank|BLS|BEA|Eurostat|ECB|this week|today|yesterday|news|dated report)[^\n]*)/i,
  );
  return p?.[1]?.trim() || "";
}
export function publicAnswerWithIDs(plan, refs) {
  if (!plan?.answer) return "";
  return plan.answer.replace(/\[(\d{1,2})\]/g, (_, id) => {
    const pub = plan.refs[Number(id) - 1];
    if (!pub) return "";
    const n = refs.findIndex(
      (r) => r.public && r.url === pub.url && r.name === pub.name,
    );
    return n < 0 ? "" : "[" + (n + 1) + "]";
  });
}
