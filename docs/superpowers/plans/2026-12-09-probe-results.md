# Regulation sources access probe results

Date: 2026-12-08

Run from the dev container (behind an outbound proxy), NOT from GitHub Actions: the Actions result is an owner action after merge (run `regs_probe.yml` via workflow_dispatch once it is on the default branch and add the table here). Command: `python -m pipeline.regs.probe`. No blocks were bypassed. A 403 or an SSL error seen here may be caused by the container's outbound proxy rather than by the site; only the Actions result settles it.

| url | status | bytes | seconds |
|---|---|---|---|
| https://www.sebi.gov.in/sebirss.xml | 200 | 17045 | 1.5 |
| https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=1&ssid=7&smid=0 | 200 | 45636 | 0.6 |
| https://www.rbi.org.in/notifications_rss.xml | 200 | 158721 | 2.1 |
| https://www.rbi.org.in/Scripts/NotificationUser.aspx | 200 | 134801 | 1.4 |
| https://www.fiuindia.gov.in/ | 200 | 247 | 2.4 |
| https://ifsca.gov.in/ | 200 | 125475 | 3.2 |
| https://incometaxindia.gov.in/ | 403 | 381 | 3.2 |
| https://www.nsdl.co.in/ | ERR SSLError | 0 | 20.9 |
| https://www.cdslindia.com/ | 403 | 5215 | 0.9 |
| https://www.nseindia.com/resources/exchange-communication-circulars | 200 | 332892 | 1.3 |
| https://www.bseindia.com/markets/MarketInfo/NoticesCirculars.aspx | 200 | 16804 | 1.1 |
| https://www.ccilindia.com/ | 200 | 325378 | 3.0 |
| https://www.dpiit.gov.in/ | 200 | 8262 | 2.1 |

## What each status means

- SEBI RSS and circulars listing (200): reachable; RSS is 17 KB of feed XML, listing is HTML. The listing URL is the SEBI circulars list (sid=1, ssid=7); confirm it is the right page when the SEBI source is built.
- RBI notifications RSS and NotificationUser.aspx (200): reachable with the RBI-specific UA handling in `common.get`.
- FIU-IND (200, only 247 bytes): answered, but the body is a stub (probably a redirect or JS shell); the real page needs a closer look before building a source.
- IFSCA (200): reachable, full HTML.
- Income-tax / CBDT (403, 381 bytes): blocked from here (likely bot protection). Not worked around; check from Actions, else drop or use a fallback.
- NSDL (ERR SSLError after retries): TLS handshake/verification failed in this container (possibly the proxy or the site's certificate chain). Verification not disabled; re-check from Actions.
- CDSL (403, 5 KB): blocked from here (error page). Not worked around; check from Actions.
- NSE circulars (200): the page shell is reachable; its data API may still need cookies, so verify separately.
- BSE notices (200): reachable (16 KB, likely an ASP.NET shell).
- CCIL (200): reachable.
- DPIIT (200): reachable (8 KB, may be a shell).
