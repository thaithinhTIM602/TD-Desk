// Load the on-device tables when opened. Display a small slice even in a fully populated cache.
export function bindEconomicBrowser(key) {
  const panel = document.getElementById("economic-data");
  if (!panel) return;
  const input = document.getElementById("economic-filter"),
    list = document.getElementById("economic-results"),
    label = document.getElementById("economic-count"),
    more = document.getElementById("economic-more");
  let records = [],
    shown = 12,
    loadedAt = 0,
    reading = false;
  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/viet nam/g, "vietnam")
      .replace(/u\.s\./g, "us");
  const top = [
    "unemployment",
    "cpi-yoy",
    "cpi-mom",
    "fedfunds",
    "treasury-curve",
    "real-gdp",
    "ecb-fx",
    "ons-cpi.GB",
    "hicp.XM",
    "wdi-growth.VN",
    "selic-target.BR",
  ];
  function render() {
    const parts = norm(input.value).trim().split(/\s+/).filter(Boolean);
    const hits = records.filter((row) =>
      parts.every((w) => row.search.includes(w)),
    );
    label.textContent =
      hits.length +
      " matching series" +
      (hits.length > shown ? " · showing " + shown : "");
    list.replaceChildren();
    for (const { r } of hits.slice(0, shown)) {
      const li = document.createElement("li"),
        details = document.createElement("details"),
        title = document.createElement("summary"),
        body = document.createElement("p"),
        source = document.createElement("a");
      title.textContent = r.title + " (" + r.details.period + ")";
      body.textContent = r.text;
      source.href = r.url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.textContent = r.source;
      const at = document.createElement("small");
      at.textContent = r.details.retrieved
        ? " · Checked " + new Date(r.details.retrieved).toLocaleString()
        : "";
      details.append(title, body, source, at);
      li.append(details);
      list.append(li);
    }
    more.hidden = hits.length <= shown;
  }
  panel.addEventListener("toggle", async () => {
    if (!panel.open || reading) return;
    if (records.length && Date.now() - loadedAt < 60000) {
      render();
      return;
    }
    reading = true;
    label.textContent = "Reading saved data…";
    try {
      const res = await fetch("/desk/studio/state", {
        cache: "no-store",
        headers: { Authorization: "Bearer " + key },
      });
      if (!res.ok) throw Error("Couldn't load the saved data on this Mac.");
      const { items } = await res.json();
      records = (items || [])
        .filter((r) => r.details?.metric && /^https:\/\//.test(r.url))
        .map((r) => {
          const m = r.details.metric,
            i = top.indexOf(m);
          return {
            r,
            rank: i < 0 ? top.length : i,
            search: norm(
              [
                r.title,
                r.details.regionName,
                r.details.region,
                r.details.period,
                r.source,
                m,
              ].join(" "),
            ),
          };
        })
        .sort((a, b) => a.rank - b.rank || a.r.title.localeCompare(b.r.title));
      loadedAt = Date.now();
      render();
    } catch (error) {
      label.textContent = error.message;
    } finally {
      reading = false;
    }
  });
  input.addEventListener("input", () => {
    shown = 12;
    render();
  });
  more.addEventListener("click", () => {
    shown += 24;
    render();
  });
}
