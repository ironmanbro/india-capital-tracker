/* Today in three sentences: what happened, the context, and what is next. build() is pure (tests/today.js); draw() feeds it live data.
   It states only what the figures show and never gives a cause. Index dates come from news reports, so they are "due", never certain. */
var ictToday = (function () {
  const M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dmy = (d) => `${+d.slice(8, 10)} ${M[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
  const gap = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  const n1 = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const FLOWS = { tab: "flows" };
  // More than five days without a new figure is longer than a weekend plus a holiday.
  const STALE = 5;

  function happened(x, last) {
    if (!last) return x.loaded ? { text: "NSDL has no daily figures for foreign funds yet.", meta: "NSDL", go: FLOWS } : { text: "The latest figures for foreign funds did not load.", meta: "Tap to try again", retry: true };
    const t = last.Total, old = gap(last.day, x.today) > STALE, who = old ? `On ${dmy(last.day)}, foreign funds` : "Foreign funds";
    return { text: t ? `${who} ${t > 0 ? "bought" : "sold"} more in Indian markets than they ${t > 0 ? "sold" : "bought"}.` : `${who} bought and sold equal amounts in Indian markets.`, day: last,
      meta: `NSDL, reported ${dmy(last.day)}${old ? ". No newer figures yet" : ""}`, go: FLOWS };
  }

  function context(x, d, last) {
    if (last) {
      const s = Math.sign(last.Total), word = s > 0 ? "buying" : "selling", upTo = `NSDL, to ${dmy(last.day)}`;
      if (s && d.length > 20) {
        let i = d.length - 2; while (i >= 0 && d[i].Total * s < last.Total * s) i--;
        if (d.length - 1 - i >= 20) return { text: i < 0 ? `That is the most net ${word} in one day in at least ${n1(d.length, "reported day")}.` : `That is the most net ${word} in one day since ${dmy(d[i].day)}.`, meta: upTo, go: FLOWS };
      }
      const ym = last.day.slice(0, 7), mon = d.filter((r) => r.day.startsWith(ym)), sum = mon.reduce((a, r) => a + r.Total, 0);
      if (mon.length > 1) {
        const when = `${ym < x.today.slice(0, 7) ? "In" : "So far in"} ${M[+ym.slice(5) - 1]}`;
        return { text: Math.round(sum) ? `${when}, they have ${sum > 0 ? "bought" : "sold"} ${x.amt(Math.abs(sum))} more than they ${sum > 0 ? "sold" : "bought"}.` : `${when}, they have bought and sold about the same amount.`,
          meta: `NSDL, ${+mon[0].day.slice(8)} to ${dmy(last.day)}, ${n1(mon.length, "reported day")}`, go: FLOWS };
      }
      let n = 0; while (s && n < d.length && Math.sign(d[d.length - 1 - n].Total) === s) n++;
      if (n > 1) return { text: `They have been net ${s > 0 ? "buyers" : "sellers"} for ${n1(n, "reported day")} in a row.`, meta: upTo, go: FLOWS };
    }
    const top = (x.sector || []).filter((r) => r.net_equity_usd_mn && !/^(others|diversified)$/i.test(r.sector)).sort((a, b) => Math.abs(b.net_equity_inr_cr) - Math.abs(a.net_equity_inr_cr))[0];
    if (top) { const v = top.net_equity_usd_mn; return { text: `Their biggest sector move in shares was ${top.sector}: they ${v > 0 ? "bought" : "sold"} ${x.usd(Math.abs(v))} more than they ${v > 0 ? "sold" : "bought"}.`, meta: `NSDL, shares only, fortnight to ${dmy(top.as_of)}`, go: { tab: "sector" }, sector: slug(top.sector) }; }
    return { text: "There is nothing to compare with yet.", meta: "NSDL", go: FLOWS };
  }

  function next(x) {
    const up = (rows, k) => (rows || []).filter((r) => String(r[k] || "") >= x.today).sort((a, b) => String(a[k]).localeCompare(String(b[k])));
    const rules = up(x.rules, "effective_on"), ix = up(x.index, "day").filter((r) => !/^preview/i.test(r.event)), hol = up(x.holidays, "day").filter((r) => new Date(r.day).getUTCDay() % 6);   // weekends are closed anyway
    const part = [x.rules, x.index, x.holidays].some((r) => !r) ? ". Some dates did not load" : "", on = (d) => d === x.today ? "today" : `on ${dmy(d)}`;
    const day = [rules[0]?.effective_on, ix[0]?.day, hol[0]?.day].filter(Boolean).sort()[0];
    if (!day) return part ? { text: "Upcoming dates did not load.", meta: "Reload the page to try again", go: { tab: "regulation", open: "acc-cal" } } : { text: "No dated event is listed yet.", meta: "Index changes, rules and market holidays", go: { tab: "regulation", open: "acc-cal" } };
    if (rules[0]?.effective_on === day) {
      const same = [...new Map(rules.filter((r) => r.effective_on === day).map((r) => [r.url, r])).values()], r = same[0];   // one document can be stored twice
      return { text: `${same.length === 1 ? `A ${r.regulator || "new"} rule takes` : `${same.length} rules take`} effect ${on(day)}: ${String(r.title).replace(/^(.{90}\S*)\s.*$/, "$1…")}${same.length > 1 ? `, and ${same.length - 1} more` : ""}.`, meta: `${r.regulator || "Regulator"}, official document${part}`, go: { tab: "regulation", open: "acc-cal" } };
    }
    if (ix[0]?.day === day) {
      const r = ix[0], what = r.event.replace(/^Scheduled [a-z ]+: /, "").split(/\.\s+(?=[A-Z])/)[0].replace(/\.$/, "");
      return { text: `${r.provider} index update due ${day === x.today ? "today" : dmy(day)}: ${what}.`, meta: `${r.source}, media report${day === x.today ? `, ${dmy(day)}` : ""}. Dates can change${part}`, go: { tab: "flows", open: "acc-big" } };
    }
    return { text: `Indian stock markets are closed ${on(day)} for ${hol[0].description.replace(/\*$/, "")}.`, meta: `NSE holiday list${day === x.today ? `, ${dmy(day)}` : ""}${part}`, url: "https://www.nseindia.com/resources/exchange-communication-holidays" };
  }

  // x: daily (oldest first, ₹ crore), loaded, sector, index, rules, holidays (null = did not load), today (YYYY-MM-DD), amt(₹ crore) and usd(US$ million) as text.
  function build(x) {
    // A day whose total is missing arrives as 0 beside real equity or debt figures: leave it out instead of calling it zero.
    const d = x.daily.filter((r) => r.Total || Math.abs((r.Equity || 0) + (r.Debt || 0)) < 1), last = d[d.length - 1];
    return [{ k: "What happened", ...happened(x, last) }, { k: "In context", ...context(x, d, last) }, { k: "What’s next", ...next(x) }];
  }

  let extra = null, drawn = "";
  async function draw(failed) {
    const box = $("today-l"); if (!box || !(failed || flows.loaded || state.eventsLoaded)) return;   // still loading: the placeholder stays
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), get = (p) => api(p).then((r) => Array.isArray(r) ? r : null).catch(() => null);
    extra = extra || Promise.all([get("fpi_sector_latest?select=as_of,sector,net_equity_inr_cr,net_equity_usd_mn"), get(`index_events?select=day,provider,event,source&day=gte.${today}&order=day.asc&limit=20`), get(`mkt_holidays?select=day,description&segment=eq.CM&day=gte.${today}&order=day.asc&limit=10`),
      get(`stories?select=url,title,regulator,effective_on&event_type=eq.regulation&effective_on=gte.${today}&order=effective_on.asc&limit=20`)]);
    const [sector, index, holidays, rules] = await extra;
    const rows = build({ daily: flows.daily, loaded: flows.loaded, sector, index, holidays, rules, today, amt: (cr) => fmtUsd(usdMOf(cr)), usd: fmtUsd });
    const sg = (cr) => `${cr < 0 ? "−" : "+"}${fmtUsd(Math.abs(usdMOf(cr)))}`;
    const html = rows.map((r, i) => {
      const body = `<span class="td-k">${esc(r.k)}</span>${r.day ? `<span class="td-n ${r.day.Total < 0 ? "out" : "in"}">${crore(r.day.Total)}</span>` : ""}<span class="td-t">${esc(r.text)}</span>${r.day ? `<span class="td-m">Equity ${sg(r.day.Equity)} · Debt ${sg(r.day.Debt)}</span>` : ""}<span class="td-m">${esc(r.meta)}${r.retry ? "" : ` <span aria-hidden="true">${r.url ? "↗" : "→"}</span>`}</span>`;
      return `<li>${r.retry ? `<button type="button" data-i="${i}">${body}</button>` : r.url ? `<a href="${safeUrl(r.url)}" target="_blank" rel="noopener">${body}</a>` : `<a href="${r.sector ? `/sectors/${r.sector}` : `/?tab=${r.go.tab}`}" data-i="${i}">${body}</a>`}</li>`;
    }).join("");
    if (html === drawn) return;   // keeps keyboard focus when nothing changed
    drawn = box.innerHTML = html; box.removeAttribute("aria-busy");
    box.querySelectorAll("[data-i]").forEach((el) => el.onclick = async (ev) => {
      const r = rows[+el.dataset.i];
      if (r.retry) { el.disabled = true; el.querySelector(".td-m").textContent = "Loading…"; await loadFlows(); drawn = ""; try { render(); } catch {} return draw(true); }
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;   // let the browser open a new tab
      ev.preventDefault(); if (r.sector) sct.s = r.sector; goSpec(r.go);
    });
  }
  return { build, draw };
})();
if (typeof module !== "undefined") module.exports = ictToday;
