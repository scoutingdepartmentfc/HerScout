#!/usr/bin/env python3
"""
Scrape Opta Women's Power Rankings from theanalyst.com and update teams.opta_rating / opta_global_rank in Supabase.
Matches each row by Opta team ID extracted from the badge <img src="...&id=<team_id>">, with fallback to team name.
"""
import os
import re
import sys
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

from dotenv import load_dotenv
from playwright.sync_api import sync_playwright
from supabase import create_client

URL = "https://theanalyst.com/articles/who-are-the-best-football-team-in-the-world-opta-power-rankings?type=womens"


def extract_team_id(img_src: str | None) -> str | None:
    if not img_src:
        return None
    qs = parse_qs(urlparse(img_src).query)
    ids = qs.get("id")
    if ids and ids[0]:
        return ids[0].strip()
    return None


def scrape_rankings() -> list[dict]:
    rows_out: list[dict] = []
    seen_keys: set[str] = set()

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page.wait_for_selector("table tbody tr", timeout=45000)

        while True:
            trs = page.query_selector_all("table tbody tr")
            for tr in trs:
                tds = tr.query_selector_all("td")
                if len(tds) < 4:
                    continue
                team_cell = tds[1]
                img = team_cell.query_selector("img")
                img_src = img.get_attribute("src") if img else None
                opta_id = extract_team_id(img_src)
                team_name = (team_cell.inner_text() or "").strip()
                rating_str = (tds[2].inner_text() or "").strip()
                global_rk_str = (tds[3].inner_text() or "").strip()
                try:
                    rating = float(rating_str)
                except ValueError:
                    continue
                try:
                    global_rk = int(re.sub(r"\D", "", global_rk_str))
                except ValueError:
                    global_rk = None

                key = opta_id or team_name.lower()
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                rows_out.append(
                    {
                        "opta_id": opta_id,
                        "name": team_name,
                        "rating": rating,
                        "global_rank": global_rk,
                    }
                )

            # Next page button in pagination container
            next_btn = page.query_selector("div[class*='pagination-container'] button:last-of-type")
            if not next_btn or next_btn.is_disabled():
                break
            prev_first = (trs[0].inner_text() if trs else "")
            next_btn.click()
            page.wait_for_timeout(400)
            new_trs = page.query_selector_all("table tbody tr")
            new_first = (new_trs[0].inner_text() if new_trs else "")
            if new_first == prev_first:
                break

        browser.close()
    return rows_out


def main() -> int:
    load_dotenv(".env.local")
    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 1

    db = create_client(url, key)
    rankings = scrape_rankings()
    print(f"Scraped {len(rankings)} Opta Power Rankings rows.")

    teams_res = db.table("teams").select("id, name").execute()
    teams = teams_res.data or []
    by_id = {t["id"]: t for t in teams}
    by_name = {t["name"].strip().lower(): t for t in teams if t.get("name")}

    now_iso = datetime.now(timezone.utc).isoformat()
    updated = 0
    for r in rankings:
        target = by_id.get(r["opta_id"]) if r["opta_id"] else None
        if not target:
            continue
        db.table("teams").update(
            {
                "opta_rating": r["rating"],
                "opta_global_rank": r["global_rank"],
                "opta_rating_updated_at": now_iso,
            }
        ).eq("id", target["id"]).execute()
        updated += 1

    print(f"Updated opta_rating for {updated} teams in Supabase.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
