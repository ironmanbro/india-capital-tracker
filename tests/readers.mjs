// Readers inside the Supabase functions: a filing's foreign totals, and NSDL's archive page. Run: node readers.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { parseForeignTotals } from "../supabase/functions/ingest/shp.ts";
const line = (c, v) => `<in:ShareholdingAsAPercentageOfTotalNumberOfShares contextRef="${c}_ContextI" unitRef="p">${v}</in:ShareholdingAsAPercentageOfTotalNumberOfShares>`;
const doc = (whole, one, day = "2026-09-30") => `<x xmlns:in="x"><in:Symbol contextRef="MainI">ABC</in:Symbol><in:NameOfTheCompany contextRef="MainI">A &amp; B Limited</in:NameOfTheCompany><in:DateOfReport contextRef="MainI">${day}</in:DateOfReport>${line("ShareholdingPattern", whole)}${line("InstitutionsForeignPortfolioInvestorCategoryOne", one)}${line("ForeignDirectInvestment", 0)}<in:NumberOfShares contextRef="ShareholdingPattern_ContextI">1,000</in:NumberOfShares></x>`;
for (const d of [doc(1, 0.005), doc(100, 0.5)]) {   // half a percent, written as a fraction or as a percentage
  const r = parseForeignTotals(d);
  assert.deepEqual([r.fpi_cat1_pct, r.fdi_pct, r.fpi_cat2_pct, r.quarter_end, r.total_shares, r.company], [0.5, 0, null, "2026-09-30", 1000, "A & B Limited"]);
}
assert.equal(parseForeignTotals(doc(0.9, 0.1)), null);                 // no clean grand total
assert.equal(parseForeignTotals(doc(1, 0.1, "2026-10-14")), null);     // filed after a share issue, not at a quarter end

const src = readFileSync(new URL("../supabase/functions/flows/index.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const parseArchive = new Function(stripTypeScriptTypes(part("const MONTHS", "// NSDL and RBI drop") + part("const cellText", "// ---------- NSDL: month-by-month").replace(/async function runArchive[\s\S]*/, "")) + ";return parseArchive")();
const td = (...c) => c.map((x) => `<td align='right'>${x}</td>`).join("");
const block = (head, eq, tot) => `<tr><td rowspan='25'>${head}</td><td rowspan='3'>Equity</td><td>Stock Exchange</td>${td("5.00", "1.00", eq, "0.10")}<td rowspan='25'>Rs. 88.50</td></tr><tr class='total' align='right'><td>Total</td>${td("5.00", "1.00", tot, "0.10")}</tr>`;
const page = (total) => `Trends in FPI Investments<table>${block("03-Nov-2025", "4.00", "4.00")}${block("04-Nov-2025", "(9.00)", "(9.00)")}${block("Total for November", "(5.00)", total)}${block("Total for 2025", "77.00", "77.00")}</table>Derivative`;
const rows = parseArchive(page("(5.00)"), "2025-11");
assert.equal(rows.length, 4); assert.deepEqual(rows.filter((r) => r.segment === "Total").map((r) => [r.day, r.net_cr, r.fx]), [["2025-11-03", 4, 88.5], ["2025-11-04", -9, 88.5]]);
assert.throws(() => parseArchive(page("(8.00)"), "2025-11"), /add up/);
assert.throws(() => parseArchive(page("(5.00)"), "2025-12"), /did not return/);
console.log("ok   filing totals and archive reader");
