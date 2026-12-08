# Source terms of use: factual extraction

**This is a factual extraction, NOT legal advice.** It records what each regulator's or exchange's own website says about reuse, copying, redistribution and automated access, quoted word for word and linked. It does not interpret the clauses, does not say whether the product's use is allowed, and does not replace reading the full pages. **The owner must decide, ideally with counsel, before presenting the product to a bank or using it commercially.**

How this was gathered: on 2026-12-08, from the development container (behind an outbound proxy), using `pipeline/regs/common.py` `get` (about 1 request a second, official domains, no blocks bypassed). For each source: `robots.txt`, and the terms, disclaimer, copyright or website-policy page if the site's own footer or sitemap linked to it and it could be read. Quotes are at most 300 characters. A clause that is not quoted here may still exist; a keyword scan (reproduce, redistribute, commercial, copy, crawl, scrape, automated, permission) was used on pages that were readable.

Flag column meanings: **restricts** = restricts commercial reuse or redistribution, or reproduction needs prior permission, or automated collection is prohibited (the cell says which); **permits with attribution** = reproduction allowed if the source is acknowledged; **silent** = a terms/disclaimer page was read and no reuse clause was found; **could not check** = no readable terms page was found or reachable.

Important for the owner (all from the quotes below): the NSE and CCIL pages prohibit automated data collection, and CCIL and FIU-IND restrict commercial use. The NSE (`pipeline/regs/sources/exchanges.py`) and FIU-IND (`fiu.py`) collectors are therefore DISABLED BY DEFAULT in `pipeline/regs/run.py`; they run only if the environment variable `REGS_ENABLE` lists them (`REGS_ENABLE=nse,fiu`), which is the owner's decision. Note that SEBI, RBI and CCIL fetches (the older `regs`, `ifsca-regs` and `ccil-fpi` edge functions) already run in production and are not affected by this switch. Before the switch the product collected from NSE and FIU-IND automatically, and an older edge function (`supabase/functions/ccil-fpi`) fetches CCIL's FPI page automatically. SEBI says reproduction needs permission by mail.

## Summary

| Source | Flag | Terms page read |
|---|---|---|
| SEBI | restricts (reproduction needs prior permission; "commercial" not mentioned) | Yes |
| RBI | permits with attribution (caching and framing prohibited) | Yes |
| FIU-IND | restricts (commercial use prohibited without written permission) | Yes |
| CBDT / Income-tax Department, incometax.gov.in | permits with attribution | Yes |
| CBDT / Income-tax Department, incometaxindia.gov.in | could not check (HTTP 403) | No |
| IFSCA | could not check (no terms page found) | No |
| DPIIT | could not check (no terms page found) | No |
| NSE | restricts (automated collection prohibited; copying for non-commercial use only) | Yes |
| BSE | could not check (pages are a script-driven shell) | No |
| NSDL | silent (and the site is on a domain not in the repo's list) | Yes |
| CDSL | could not check (HTTP 403 on every page; robots.txt readable) | No |
| CCIL | restricts (commercial use and automated collection prohibited) | Yes |
| Ministry of Finance (DEA) / India Code | could not check (TLS failure, connection error, timeout) | No |

## Per source

### SEBI
- robots.txt: https://www.sebi.gov.in/robots.txt, fetched 2026-12-08, HTTP 200. Quote: "User-agent: * / Disallow: / Disallow: /js / Disallow: /hindi/js / Disallow: /css / Disallow: /hindi/css" (the first `Disallow:` is empty; only script and style folders are disallowed).
- Terms page: https://www.sebi.gov.in/website-policy.html (linked as "Website Policy", "Terms & Conditions" and "Privacy Policy" in the site map), fetched 2026-12-08, HTTP 200.
- Quote (Copyright Policy): "Material featured on this Website may be reproduced free of charge after taking proper permission by sending a mail to us. However, the material has to be reproduced accurately and not to be used in a derogatory manner or in a misleading context."
- Flag: **restricts** (permission by mail required before reproduction; the clause does not use the word "commercial").

### RBI
- robots.txt: https://www.rbi.org.in/robots.txt, fetched 2026-12-08, HTTP 418 (not readable from here; not worked around).
- Terms page: https://www.rbi.org.in/Scripts/Disclaimer.aspx ("Disclaimer and Website Policies"), fetched 2026-12-08, HTTP 200.
- Quote (Copyright Policy): "The material featured on this website may be reproduced accurately and without modification, subject to appropriate acknowledgement of the RBI as the source."
- Second quote (links): "caching and links to, and the framing of this Web Site or any of the contents are prohibited" (followed in the page by an exception for linking, which needs notice or permission).
- Flag: **permits with attribution** (the same page prohibits caching and framing, quoted above).

### FIU-IND
- robots.txt: https://fiuindia.gov.in/robots.txt (bare host; the `www` host was also tried), fetched 2026-12-08, HTTP 200 but the body is a "Request Rejected" page from a firewall, not a robots file. Not worked around.
- Terms pages: https://fiuindia.gov.in/files/Footer_Links/TermsConditions.html and https://fiuindia.gov.in/files/Footer_Links/websitepolicy.html (both linked from the site footer), fetched 2026-12-08, HTTP 200.
- Quote (Terms & Conditions): "Commercial use of web contents is prohibited without the written permission of the Department."
- Quote (Website Policies, Copyright Policy): "The material posted on the website may be reproduced without formal permission for the purposes of non-commercial research, private study, review and news reporting provided that the material is appropriately attributed."
- Flag: **restricts** (commercial use needs written permission).

### CBDT / Income-tax Department
- incometax.gov.in (the e-filing portal, collected by `pipeline/regs/sources/cbdt.py`):
  - robots.txt: https://www.incometax.gov.in/robots.txt, fetched 2026-12-08, HTTP 200, but it redirects to the portal's HTML page; no robots file was found.
  - Terms page: https://www.incometax.gov.in/iec/foportal/using-the-portal/webSitePolicies, fetched 2026-12-08, HTTP 200.
  - Quote (Copyright Policy): "Any material featured on this Portal may be reproduced free of charge, provided such material is reproduced accurately, in its true context and connotation, and is not used in any derogatory or misleading manner whatsoever."
  - Second quote: "Wherever such material is being published or issued to others, the source must be prominently and correctly acknowledged."
  - Flag: **permits with attribution**.
- incometaxindia.gov.in (the notifications and circulars database): robots.txt and home page both HTTP 403 on 2026-12-08; no terms page reachable. Not worked around. Flag: **could not check** (HTTP 403).

### IFSCA
- robots.txt: https://ifsca.gov.in/robots.txt, fetched 2026-12-08, HTTP 404 (no robots file).
- Terms page: no terms, disclaimer or copyright link was found in the markup of https://ifsca.gov.in/ (only cookie-settings and screen-reader links). Four guessed paths under `/Pages/Contents/` returned the same 73 KB page as an unknown address, so they are not evidence of a terms page. Result: **no terms page found**.
- Flag: **could not check**.

### DPIIT
- robots.txt: https://www.dpiit.gov.in/robots.txt, fetched 2026-12-08, HTTP 200. Quote: "User-agent: * / Allow: /".
- Terms page: the site is a script-driven app; the home page HTML has no terms, disclaimer or copyright link, and guessed paths returned the same app shell. Result: **no terms page found**.
- Flag: **could not check**.

### NSE
- robots.txt: https://www.nseindia.com/robots.txt (redirects to https://www.nseindia.in/robots.txt), fetched 2026-12-08, HTTP 200. Quote: "User-agent: * / Allow: / / Disallow: /market-data-test".
- Terms page: https://www.nseindia.in/static/nse-terms-of-use (footer "Terms of Use"; the site redirects nseindia.com to nseindia.in), fetched 2026-12-08, HTTP 200.
- Quote (Terms of Use): "User is prohibited to conduct any systematic or automated data collection activities (including scraping, data mining, data extraction and data harvesting) on or in relation to our Website / Mobile Application."
- Quote (same page): "any information or content or data on the Website / Mobile Application shall not be copied, modified, reverse engineer, reproduced, uploaded, transmitted, posted, stored ... without prior written permission of NSE."
- Quote (Copyright page, https://www.nseindia.in/static/nse-copyright): "Users may view, print copies and download the Content for personal, non-commercial or educational purpose without in any way amending, altering, deleting or modifying any part of the Content"
- Flag: **restricts** (automated collection prohibited; copying needs written permission; copying allowed for non-commercial or educational use).

### BSE
- robots.txt: https://www.bseindia.com/robots.txt, fetched 2026-12-08, HTTP 200, but the body is the site's HTML app shell, not a robots file.
- Terms page: the footer and sitemap (https://www.bseindia.com/sitemap.xml) gave no terms link, and the guessed `/static/about/disclaimer` and `/static/about/terms_conditions` return the same app shell. Result: **no terms page found / not readable by a plain fetch**.
- Flag: **could not check**.

### NSDL
- robots.txt: https://nsdl.co.in/robots.txt failed TLS verification (SSLError) from this container; verification not disabled. NSDL's current site, https://nsdl.com/ (not on the repo's official-domain list in `pipeline/regs/seed.py`; it was reached by trying the bare name and was used here only to read policy pages), has https://nsdl.com/robots.txt, fetched 2026-12-08, HTTP 200. Quote: "User-agent: * / Allow: / / Disallow: /*?_rsc / Disallow: /*?sfvrsn= / Disallow: /*?searchTag=".
- Terms pages: https://nsdl.com/disclaimer, https://nsdl.com/terms-and-conditions (footer "Terms of Use"; the text is about the investor SMS/e-mail alerts facility) and https://nsdl.com/privacy-policy, fetched 2026-12-08, HTTP 200. The keyword scan found no clause about copying, reuse, redistribution or automated access.
- Quote (Disclaimer): "The information contained in this site is compiled for the convenience of site visitors."
- Flag: **silent**. NSDL is not currently collected by this product.

### CDSL
- robots.txt: https://www.cdslindia.com/robots.txt, fetched 2026-12-08, HTTP 200. Quote: "User-agent: * / Content-Signal: search=yes,ai-train=yes,use=reference / Allow: /" (the file also lists named AI agents as disallowed).
- Terms page: the home page and two guessed footer paths returned HTTP 403 (not worked around); no terms page was read.
- Flag: **could not check**. CDSL is not currently collected by this product.

### CCIL
- robots.txt: https://www.ccilindia.com/robots.txt, fetched 2026-12-08, HTTP 200. Quote: "User-Agent: * / Disallow:" (nothing disallowed).
- Terms page: https://www.ccilindia.com/documents/d/ccil/terms-of-use (PDF, linked from the footer as "Terms of Use"), fetched 2026-12-08, HTTP 200. Disclaimer: https://www.ccilindia.com/web/ccil/disclaimer.
- Quote (4.1): "The User shall not directly or indirectly download/modify/alter/change/vary /transform /revise /translate/copy/publish/distribute or otherwise disseminates any Content available on the Website for any commercial uses, except with the express written consent of CCIL."
- Quote (4.8): "The User shall not conduct any systematic or automated data collection activities which include but are not limited to scrapping, data mining, data extraction and data harvesting on or in relation to the Website."
- Flag: **restricts**. Note: `supabase/functions/ccil-fpi/index.ts` already fetches CCIL's FPI page automatically for the Flows/limits data; that predates the regulation library.

### Ministry of Finance (DEA) and India Code
- https://dea.gov.in/ failed TLS verification (SSLError) and https://www.finmin.gov.in/ gave a connection error on 2026-12-08; no robots or terms page was read.
- India Code, https://www.indiacode.nic.in/: home page HTTP 200 (a 2 KB shell); `robots.txt` timed out on two attempts; no terms link found.
- Flag: **could not check**.

## What the owner should do next

Read the quoted pages in a browser (this extraction can miss clauses the plain fetch could not read), and for the rows flagged **restricts** or **could not check** decide, with counsel, whether to ask for written permission, switch the source to a manual or licensed feed, or drop it before showing the product to a bank. Nothing in this repository changes because of this document.
