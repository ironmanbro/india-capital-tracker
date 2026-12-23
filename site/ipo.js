/* IPO dates on the Bulk Deals & Filings tab: issues open or coming up on NSE, and when anchor investors' shares come free. Loaded when the tab opens. */
var ictIpo = (function () {
  const add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const TYPE = { eq: "Main board", equity: "Main board", sme: "SME" };
  // 30 and 90 days after allotment, for closed main-board IPOs whose last date is still ahead.
  // shortcut: allotment = next weekday after closing, holidays ignored; use the real date once a feed carries it.
  function lockIns(issues, today) {
    const seen = new Set();
    return issues.filter((x) => TYPE[(x.kind || "").toLowerCase()] === "Main board" && x.close_date && x.close_date < today && !seen.has(x.symbol) && seen.add(x.symbol)).map((x) => {
      let a = add(x.close_date, 1); while ([0, 6].includes(new Date(a + "T00:00:00Z").getUTCDay())) a = add(a, 1);
      return { ...x, d30: add(a, 30), d90: add(a, 90) };
    }).filter((x) => x.d90 >= today).sort((a, b) => (a.d30 >= today ? a.d30 : a.d90).localeCompare(b.d30 >= today ? b.d30 : b.d90));
  }
  let list = null;
  async function draw() {
    const box = $("ipo"); if (!box) return;
    list ||= await api("issues?select=symbol,company,kind,open_date,close_date,price_band&order=close_date.desc").catch(() => null);
    if (!list?.length) { list = null; box.hidden = true; return; }
    const today = dayStr(new Date()), seen = new Set(), next = list.filter((x) => TYPE[(x.kind || "").toLowerCase()] && x.close_date >= today && !seen.has(x.symbol) && seen.add(x.symbol)).sort((a, b) => a.open_date.localeCompare(b.open_date));
    const free = lockIns(list, today), from = list.reduce((a, x) => x.close_date && x.close_date < a ? x.close_date : a, today);
    const table = (heads, rows) => `<div class="scroll"><table class="ivt cty-emt"><thead><tr>${heads.map((h, i) => `<th scope="col"${i ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const past = (d) => toDMY(d) + (d < today ? " (passed)" : "");
    box.innerHTML = `<h3>IPO dates</h3><p class="sub">${next.length ? `${next.length} open or coming up on NSE.` : "No IPO open or announced on NSE right now."} ${free.length ? `${free.length} recent IPOs have an anchor lock-in date ahead.` : ""}</p>
      ${next.length ? table(["Company", "Board", "Opens", "Closes", "Price band"], next.map((x) => [x.company, TYPE[x.kind.toLowerCase()], toDMY(x.open_date), toDMY(x.close_date), x.price_band || "–"])) : ""}
      ${free.length ? `<details><summary>When anchor investors can sell (${free.length})</summary>${table(["Company", "Issue closed", "First half, about", "Second half, about"], free.map((x) => [x.company, toDMY(x.close_date), past(x.d30), past(x.d90)]))}
        <p class="note">Estimated dates. SEBI locks half of an anchor investor's IPO shares for 30 days from allotment and the other half for 90 days. NSE's list has no allotment date, so we take the next weekday after the issue closed; a holiday moves it. Only IPOs that had anchor investors are affected: check the prospectus. Main-board IPOs closed since ${toDMY(from)}, when we began collecting them. <a href="https://www.sebi.gov.in/sebi_data/attachdocs/nov-2021/1637068757745.pdf" target="_blank" rel="noopener">SEBI paper on the lock-in</a></p></details>` : ""}`;
    box.hidden = false;
  }
  return { draw, lockIns };
})();
