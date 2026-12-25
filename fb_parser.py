import json
import re
from typing import Any, Dict, List, Optional, Set
from urllib.parse import urlparse

SELF_SNIPPETS = {"你", "You", "自分", "나", "Vous"}
ALLOWED_PROFILE_HOSTS = {"www.facebook.com", "facebook.com", "m.facebook.com", "web.facebook.com"}


def sanitize_profile_url(raw_url: Optional[str], fb_id: str) -> str:
    """Strictly allow only HTTPS Facebook profile URLs; fallback to safe numeric ID URL."""
    safe_fallback = f"https://www.facebook.com/{fb_id}" if fb_id.isdigit() else "https://www.facebook.com/"
    if not raw_url or not isinstance(raw_url, str):
        return safe_fallback
    url = raw_url.strip()
    if url.startswith("//"):
        url = "https:" + url
    try:
        parsed = urlparse(url)
    except Exception:
        return safe_fallback
    if parsed.scheme != "https":
        return safe_fallback
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_PROFILE_HOSTS:
        return safe_fallback
    return url


def sanitize_avatar_url(raw_url: Optional[str]) -> Optional[str]:
    """Strictly allow only HTTPS URLs hosted on fbcdn.net (blocks tracking pixels & local SSRF)."""
    if not raw_url or not isinstance(raw_url, str):
        return None
    url = raw_url.strip()
    if url.startswith("//"):
        url = "https:" + url
    try:
        parsed = urlparse(url)
    except Exception:
        return None
    if parsed.scheme != "https":
        return None
    host = (parsed.hostname or "").lower()
    if host == "fbcdn.net" or host.endswith(".fbcdn.net"):
        return url
    return None


def _extract_json_after_pattern(text: str, pattern: str) -> Optional[Any]:
    """
    Use json.JSONDecoder().raw_decode() starting right after a regex marker.
    Unlike non-greedy regex (.*?), raw_decode handles arbitrary nested braces/brackets
    and strings containing ']}' without premature truncation or catastrophic backtracking.
    """
    decoder = json.JSONDecoder()
    for match in re.finditer(pattern, text):
        start_idx = match.end()
        # Skip leading whitespace if any
        while start_idx < len(text) and text[start_idx] in " \t\r\n":
            start_idx += 1
        if start_idx >= len(text):
            continue
        try:
            obj, _ = decoder.raw_decode(text, start_idx)
            return obj
        except json.JSONDecodeError:
            continue
    return None


def _find_nested_key(obj: Any, target_key: str) -> List[Any]:
    results: List[Any] = []
    stack = [obj]
    while stack:
        curr = stack.pop()
        if isinstance(curr, dict):
            if target_key in curr:
                results.append(curr[target_key])
            for v in curr.values():
                if isinstance(v, (dict, list)):
                    stack.append(v)
        elif isinstance(curr, list):
            for item in curr:
                if isinstance(item, (dict, list)):
                    stack.append(item)
    return results


def parse_facebook_source(html_text: str) -> Dict[str, Any]:
    """
    完全離線解析 Facebook 首頁 HTML 原始碼，不連網、不使用任何登入 session。
    使用 json.JSONDecoder.raw_decode() 精準解析巢狀 JSON，並對所有 URL 執行嚴格白名單驗證。
    """
    if not html_text or len(html_text.strip()) < 200:
        raise ValueError("INPUT_TOO_SHORT")

    if 'name="email" id="email"' in html_text and "bootstrap_keywords" not in html_text:
        raise ValueError("NOT_LOGGED_IN_PAGE")

    # 1. Detect logged-in viewer ID
    viewer_id: Optional[str] = None
    m_user = re.search(r"__user=(\d+)", html_text)
    if m_user:
        viewer_id = m_user.group(1)
    else:
        m_uid = re.search(r'"USER_ID"\s*:\s*"(\d+)"', html_text)
        if m_uid and m_uid.group(1) != "0":
            viewer_id = m_uid.group(1)

    # 2. Extract AvailableListInitialData via raw_decode
    active_ids: Set[str] = set()
    last_active_map: Dict[str, int] = {}
    avail_data = _extract_json_after_pattern(
        html_text,
        r'\["AvailableListInitialData"\s*,\s*\[\]\s*,\s*(?=\{)',
    )
    if isinstance(avail_data, dict):
        for uid in avail_data.get("activeList") or []:
            active_ids.add(str(uid))
        for uid, ts in (avail_data.get("lastActiveTimes") or {}).items():
            if isinstance(ts, (int, float)):
                last_active_map[str(uid)] = int(ts)

    # 3. Extract messenger_inbox_tray_contacts & recent_searches from JSON script tags
    sidebar_map: Dict[str, Dict[str, Any]] = {}
    recent_search_ids: Set[str] = set()

    scripts = re.findall(r'<script[^>]*type="application/json"[^>]*>(.*?)</script>', html_text, re.S)
    for s in scripts:
        need_tray = "messenger_inbox_tray_contacts" in s
        need_recent = "recent_searches" in s
        if not need_tray and not need_recent:
            continue
        try:
            data = json.loads(s)
        except Exception:
            continue

        if need_tray and not sidebar_map:
            tray_lists = _find_nested_key(data, "messenger_inbox_tray_contacts")
            for tlist in tray_lists:
                if isinstance(tlist, list) and tlist:
                    for rank_idx, entry in enumerate(tlist, 1):
                        if not isinstance(entry, dict):
                            continue
                        contact = entry.get("contact") or {}
                        uid = str(contact.get("id") or "")
                        if not uid or not uid.isdigit():
                            continue
                        rd = entry.get("ranking_data") or {}
                        pic = contact.get("profile_picture") or {}
                        sidebar_map[uid] = {
                            "sidebar_rank": rank_idx,
                            "name": contact.get("name"),
                            "avatar_url": sanitize_avatar_url(pic.get("uri")),
                            "availability_status": rd.get("availability_status"),
                            "last_active_ts": rd.get("last_active_timestamp_sec"),
                        }
                    if sidebar_map:
                        break

        if need_recent:
            rs_objs = _find_nested_key(data, "recent_searches")
            for rs in rs_objs:
                if isinstance(rs, dict) and isinstance(rs.get("edges"), list):
                    for edge in rs["edges"]:
                        if not isinstance(edge, dict):
                            continue
                        node = edge.get("node") or {}
                        for candidate in (node, node.get("entity") or {}, node.get("profile") or {}):
                            if isinstance(candidate, dict):
                                cid = candidate.get("id")
                                if cid and str(cid).isdigit():
                                    recent_search_ids.add(str(cid))

    # 4. Extract bootstrap_keywords.edges via raw_decode
    edges = _extract_json_after_pattern(
        html_text,
        r'"?bootstrap_keywords"?\s*:\s*\{\s*"edges"\s*:\s*(?=\[)',
    )
    if not isinstance(edges, list) and not sidebar_map:
        raise ValueError("NO_PARSEABLE_DATA")

    account_name: Optional[str] = None
    items_by_id: Dict[str, Dict[str, Any]] = {}

    if isinstance(edges, list):
        for edge in edges:
            node = edge.get("node") if isinstance(edge, dict) else None
            if not isinstance(node, dict):
                continue

            info_raw = node.get("item_logging_info") or "{}"
            try:
                info = json.loads(info_raw) if isinstance(info_raw, str) else info_raw
            except Exception:
                info = {}

            sts = node.get("sts_info") or {}
            dn = sts.get("direct_nav_result")
            hc = sts.get("high_confidence_result")

            fb_id: Optional[str] = None
            name: Optional[str] = None
            avatar_url: Optional[str] = None
            profile_url: Optional[str] = None
            snippet: Optional[str] = None
            is_friend = False

            if isinstance(dn, dict) and dn.get("entity_type") == "user":
                fb_id = str(dn.get("ent_id") or "")
                name = dn.get("title")
                avatar_url = sanitize_avatar_url(dn.get("img_url"))
                profile_url = sanitize_profile_url(dn.get("link_url"), fb_id)
                snippet = dn.get("snippet")
                if (snippet in SELF_SNIPPETS) or (viewer_id and fb_id == viewer_id):
                    account_name = name
                    if not viewer_id and fb_id:
                        viewer_id = fb_id
                    continue
                is_friend = dn.get("type") == "FRIEND"
            elif isinstance(hc, dict) and hc.get("source_as_enum") == "TYPEAHEAD_USER_MARKER":
                fb_id = str(hc.get("hcm_id") or "")
                name = hc.get("text")
                avatar_url = sanitize_avatar_url(hc.get("picture_url"))
                profile_url = sanitize_profile_url(None, fb_id)
                snippet = hc.get("snippet")
                if viewer_id and fb_id == viewer_id:
                    account_name = name
                    continue
                is_friend = False
            else:
                continue

            if not fb_id or not fb_id.isdigit() or not name:
                continue

            features = info.get("features") or {}
            score_16173 = float(features.get("16173") or 0.0)

            sb = sidebar_map.get(fb_id)
            avail_status = None
            last_active_ts = last_active_map.get(fb_id)
            sidebar_rank = None

            if sb:
                sidebar_rank = sb["sidebar_rank"]
                avail_status = sb["availability_status"]
                if sb.get("last_active_ts"):
                    last_active_ts = sb["last_active_ts"]
                if not avatar_url and sb.get("avatar_url"):
                    avatar_url = sb["avatar_url"]
                is_friend = True
            elif fb_id in active_ids:
                avail_status = "ACTIVE"

            if fb_id in items_by_id:
                if score_16173 <= items_by_id[fb_id]["score_16173"]:
                    continue

            items_by_id[fb_id] = {
                "fb_id": fb_id,
                "name": name,
                "avatar_url": avatar_url,
                "profile_url": profile_url,
                "is_friend": is_friend,
                "snippet": snippet,
                "score_16173": score_16173,
                "sidebar_rank": sidebar_rank,
                "availability_status": avail_status,
                "last_active_ts": last_active_ts,
                "is_recent_search": fb_id in recent_search_ids,
            }

    # 5. Merge any sidebar contacts that weren't in bootstrap_keywords
    for fb_id, sb in sidebar_map.items():
        if fb_id == viewer_id:
            continue
        if fb_id not in items_by_id and sb.get("name"):
            items_by_id[fb_id] = {
                "fb_id": fb_id,
                "name": sb["name"],
                "avatar_url": sb.get("avatar_url"),
                "profile_url": sanitize_profile_url(None, fb_id),
                "is_friend": True,
                "snippet": None,
                "score_16173": 0.0,
                "sidebar_rank": sb["sidebar_rank"],
                "availability_status": sb.get("availability_status"),
                "last_active_ts": sb.get("last_active_ts") or last_active_map.get(fb_id),
                "is_recent_search": fb_id in recent_search_ids,
            }

    items = list(items_by_id.values())

    items.sort(
        key=lambda x: (
            -(x["score_16173"] or 0.0),
            x["sidebar_rank"] if x["sidebar_rank"] is not None else 999999,
            -(x["last_active_ts"] or 0),
            x["name"].lower(),
        )
    )

    friend_counter = 0
    for idx, item in enumerate(items, 1):
        item["rank"] = idx
        if item["is_friend"]:
            friend_counter += 1
            item["friend_rank"] = friend_counter
        else:
            item["friend_rank"] = None

    return {
        "account_id": viewer_id,
        "account_name": account_name,
        "sidebar_count": len(sidebar_map),
        "items": items,
    }
