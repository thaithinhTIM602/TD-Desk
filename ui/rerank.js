import {coverageLimit} from "./source-coverage.js";

// Preserve page, original text, and citation metadata when the local model reorders hits.
function choosePassages(ranked, broad) {
  if (!broad) return ranked.slice(0, coverageLimit);
  const seen = new Set();
  const leaders = ranked.filter(hit => {
    if (seen.has(hit.name)) return false;
    seen.add(hit.name);
    return true;
  });
  return leaders.concat(ranked.filter(hit => !leaders.includes(hit))).slice(0, coverageLimit);
}

export async function rerankPassages(query, candidates, api, signal, broad) {
  const pool = candidates.slice(0, 20);
  if (pool.length < 2 || typeof api !== "function") return choosePassages(pool, broad);
  try {
    const {results} = await api("/v1/rerank", {
      model: "td-rerank", query, documents: pool.map(hit => hit.text), top_n: pool.length
    }, signal);
    const seen = new Set();
    if (!Array.isArray(results) || results.length !== pool.length) throw Error("Incomplete passage ranking");
    for (const {index, relevance_score} of results) {
      if (!Number.isInteger(index) || index < 0 || index >= pool.length || seen.has(index) || !Number.isFinite(relevance_score)) {
        throw Error("Invalid passage ranking");
      }
      seen.add(index);
    }
    const ranked = results.slice().sort((a, b) => b.relevance_score - a.relevance_score || a.index - b.index);
    return choosePassages(ranked.map(hit => pool[hit.index]), broad);
  } catch (error) {
    if (signal?.aborted || error?.status === 401 || error?.status === 403) throw error;
    return choosePassages(pool, broad);
  }
}
