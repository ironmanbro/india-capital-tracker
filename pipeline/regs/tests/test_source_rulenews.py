from regs.sources import rulenews


def item(title, source="Mint", link="https://news.google.com/a", date="Tue, 22 Dec 2026 10:00:00 GMT"):
    return f"<item><title>{title} - {source}</title><link>{link}</link><pubDate>{date}</pubDate><source url='https://x'>{source}</source></item>"


def test_keeps_rule_news_and_drops_deals_and_bad_rows():
    rows = rulenews.parse("<rss><channel>" + item("Sebi eases disclosure rules for foreign investors")
                          + item("GIC buys stake in HDFC Bank") + item("Foreign investors buy Rs 500 crore of shares")
                          + item("RBI draft norms for NRIs", link="javascript:alert(1)") + item("RBI draft norms for NRIs", date="soon") + "</channel></rss>")
    assert [r["title"] for r in rows] == ["Sebi eases disclosure rules for foreign investors"]
    r = rows[0]
    assert r["dedup_key"] == "news:sebi eases disclosure rules for foreign investors" and r["source_name"] == "Mint"
    assert r["event_type"] == "irrelevant" and r["published_at"].startswith("2026-12-22T10:00")
