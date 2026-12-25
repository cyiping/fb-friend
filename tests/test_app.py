import json
import os
import sys
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as app_module
import database
from fb_parser import parse_facebook_source, sanitize_avatar_url, sanitize_profile_url


def _make_sample_html(viewer_id="100000000000001", extra_nested=False) -> str:
    """Build an anonymized minimal Facebook-like HTML payload for deterministic tests."""
    nested_note = "test ]} nested" if extra_nested else "朋友"
    edges = [
        # Self entry (should be excluded from items, captured as account_name)
        {
            "node": {
                "item_logging_info": json.dumps({"category": "user", "features": {"16173": 0.99}}),
                "sts_info": {
                    "direct_nav_result": {
                        "ent_id": viewer_id,
                        "entity_type": "user",
                        "title": "Self User",
                        "snippet": "You",
                        "type": "FRIEND",
                        "img_url": "https://scontent-tpe1-1.fbcdn.net/self.jpg",
                        "link_url": "https://www.facebook.com/selfuser",
                    }
                },
            }
        },
        # Friend 1 with malicious javascript: link_url & non-fbcdn avatar (must be sanitized!)
        {
            "node": {
                "item_logging_info": json.dumps({"category": "user", "features": {"16173": 0.42}}),
                "sts_info": {
                    "direct_nav_result": {
                        "ent_id": "200000001",
                        "entity_type": "user",
                        "title": "Alice Friend",
                        "snippet": nested_note,
                        "type": "FRIEND",
                        "img_url": "http://127.0.0.1:9999/probe.png",
                        "link_url": "javascript:alert(1)",
                    }
                },
            }
        },
        # Non-friend creator with valid fbcdn avatar
        {
            "node": {
                "item_logging_info": json.dumps({"category": "user", "features": {"16173": 0.45}}),
                "sts_info": {
                    "high_confidence_result": {
                        "hcm_id": "300000002",
                        "source_as_enum": "TYPEAHEAD_USER_MARKER",
                        "text": "Bob Creator",
                        "snippet": "Digital creator",
                        "picture_url": "https://scontent.xx.fbcdn.net/bob.jpg",
                    }
                },
            }
        },
    ]

    avail = {
        "activeList": ["200000001"],
        "lastActiveTimes": {"200000001": 1798221284, "300000002": 1798210000},
    }
    tray_script = {
        "viewer": {
            "actor": {
                "contacts_home_renderer": {
                    "viewer": {
                        "messenger_inbox_tray_contacts": [
                            {
                                "ranking_data": {
                                    "availability_status": "ACTIVE",
                                    "last_active_timestamp_sec": 1798221284,
                                },
                                "contact": {
                                    "id": "200000001",
                                    "name": "Alice Friend",
                                    "profile_picture": {"uri": "https://scontent-tpe1-1.fbcdn.net/alice.jpg"},
                                },
                            }
                        ]
                    }
                }
            }
        }
    }

    return (
        f"<!DOCTYPE html><html><head></head><body>"
        f"<script>var u='__user={viewer_id}';</script>"
        f'<script type="application/json">{json.dumps(tray_script)}</script>'
        f'<script type="application/json">[["AvailableListInitialData",[],{json.dumps(avail)}]]</script>'
        f'<script type="application/json">{{"bootstrap_keywords":{{"edges":{json.dumps(edges)}}}}}</script>'
        f"</body></html>"
    )


@pytest.fixture()
def client(tmp_path, monkeypatch):
    test_db = str(tmp_path / "test_fb.db")
    monkeypatch.setattr(database, "DB_DIR", str(tmp_path))
    monkeypatch.setattr(database, "DB_PATH", test_db)
    database.init_db()
    with TestClient(app_module.app, base_url="http://127.0.0.1:8787") as c:
        yield c


def test_url_sanitizers():
    assert sanitize_profile_url("javascript:alert(1)", "12345") == "https://www.facebook.com/12345"
    assert sanitize_profile_url("https://evil.com/phish", "12345") == "https://www.facebook.com/12345"
    assert sanitize_profile_url("https://www.facebook.com/alice", "12345") == "https://www.facebook.com/alice"

    assert sanitize_avatar_url("http://127.0.0.1:8080/a.png") is None
    assert sanitize_avatar_url("https://evil.example/pixel.gif") is None
    assert sanitize_avatar_url("https://scontent-tpe1-1.fbcdn.net/v/a.jpg") == "https://scontent-tpe1-1.fbcdn.net/v/a.jpg"


def test_parser_raw_decode_and_xss_sanitization():
    html = _make_sample_html(extra_nested=True)
    parsed = parse_facebook_source(html)
    assert parsed["account_id"] == "100000000000001"
    assert parsed["account_name"] == "Self User"
    assert len(parsed["items"]) == 2

    by_id = {x["fb_id"]: x for x in parsed["items"]}
    alice = by_id["200000001"]
    bob = by_id["300000002"]

    assert alice["is_friend"] is True
    assert alice["profile_url"] == "https://www.facebook.com/200000001"  # javascript: stripped
    assert alice["avatar_url"] == "https://scontent-tpe1-1.fbcdn.net/alice.jpg"  # fallback to valid tray fbcdn avatar
    assert alice["sidebar_rank"] == 1
    assert alice["friend_rank"] == 1
    assert alice["snippet"] == "test ]} nested"

    assert bob["is_friend"] is False
    assert bob["avatar_url"] == "https://scontent.xx.fbcdn.net/bob.jpg"
    assert bob["rank"] == 1  # higher 16173 score (0.45 vs 0.42)


def test_api_security_headers_and_token_enforcement(client):
    # Index injects token and security headers
    res = client.get("/")
    assert res.status_code == 200
    assert app_module.APP_TOKEN in res.text
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "script-src 'self'" in res.headers["content-security-policy"]

    # Static JS/CSS must have executable MIME types compatible with X-Content-Type-Options: nosniff
    r_js = client.get("/static/app.js")
    assert r_js.status_code == 200
    assert "javascript" in r_js.headers["content-type"].lower()
    r_css = client.get("/static/styles.css")
    assert r_css.status_code == 200
    assert "text/css" in r_css.headers["content-type"].lower()

    # Missing token rejected (CSRF protection)
    r_no_tok = client.get("/api/analyses")
    assert r_no_tok.status_code == 403

    # Wrong Origin rejected
    r_bad_origin = client.get(
        "/api/analyses",
        headers={"X-App-Token": app_module.APP_TOKEN, "Origin": "https://evil.example"},
    )
    assert r_bad_origin.status_code == 403

    # DNS Rebinding Host rejected
    r_bad_host = client.get(
        "/api/analyses",
        headers={"Host": "rebind.evil.example", "X-App-Token": app_module.APP_TOKEN},
    )
    assert r_bad_host.status_code == 400


def test_end_to_end_crud_and_multi_account_trends(client):
    headers = {"X-App-Token": app_module.APP_TOKEN}

    # Paste analysis for account A
    r1 = client.post("/api/analyze/paste", json={"html": _make_sample_html("100000000000001"), "label": "Run A"}, headers=headers)
    assert r1.status_code == 200
    aid1 = r1.json()["analysis"]["id"]

    # Upload analysis for account B
    r2 = client.post(
        "/api/analyze/upload",
        files={"file": ("snap.html", _make_sample_html("100000000000002").encode("utf-8"), "text/html")},
        data={"label": "Run B"},
        headers=headers,
    )
    assert r2.status_code == 200
    aid2 = r2.json()["analysis"]["id"]

    # Trends isolated by account_id
    tr_a = client.get("/api/trends?account_id=100000000000001&friend_filter=friends", headers=headers)
    assert tr_a.status_code == 200
    assert tr_a.json()["total_analyses"] == 1
    assert tr_a.json()["total"] == 1

    # Rename & delete
    r_ren = client.patch(f"/api/analyses/{aid1}", json={"label": "Renamed A"}, headers=headers)
    assert r_ren.status_code == 200
    r_del = client.delete(f"/api/analyses/{aid2}", headers=headers)
    assert r_del.status_code == 200
