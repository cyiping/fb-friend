import os
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

DB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
DB_PATH = os.path.join(DB_DIR, "fb_friend.db")


def get_conn() -> sqlite3.Connection:
    os.makedirs(DB_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS analyses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                label TEXT NOT NULL,
                source_type TEXT NOT NULL,
                account_id TEXT,
                account_name TEXT,
                total_count INTEGER NOT NULL DEFAULT 0,
                friend_count INTEGER NOT NULL DEFAULT 0,
                non_friend_count INTEGER NOT NULL DEFAULT 0,
                sidebar_count INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS analysis_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                analysis_id INTEGER NOT NULL,
                rank INTEGER NOT NULL,
                friend_rank INTEGER,
                fb_id TEXT NOT NULL,
                name TEXT NOT NULL,
                avatar_url TEXT,
                profile_url TEXT,
                is_friend INTEGER NOT NULL DEFAULT 0,
                snippet TEXT,
                score_16173 REAL DEFAULT 0,
                sidebar_rank INTEGER,
                availability_status TEXT,
                last_active_ts INTEGER,
                is_recent_search INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_items_analysis_id ON analysis_items(analysis_id);
            CREATE INDEX IF NOT EXISTS idx_items_fb_id ON analysis_items(fb_id);
            CREATE INDEX IF NOT EXISTS idx_items_is_friend ON analysis_items(is_friend);
            CREATE INDEX IF NOT EXISTS idx_analyses_account_id ON analyses(account_id);
            """
        )
        conn.commit()
    finally:
        conn.close()

    # Restrict DB file permissions on POSIX systems
    if os.name != "nt" and os.path.exists(DB_PATH):
        try:
            os.chmod(DB_PATH, 0o600)
        except OSError:
            pass


def save_analysis(
    label: str,
    source_type: str,
    account_id: Optional[str],
    account_name: Optional[str],
    items: List[Dict[str, Any]],
    sidebar_count: int,
) -> Dict[str, Any]:
    created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    total_count = len(items)
    friend_count = sum(1 for x in items if x["is_friend"])
    non_friend_count = total_count - friend_count

    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO analyses (
                created_at, label, source_type, account_id, account_name,
                total_count, friend_count, non_friend_count, sidebar_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                created_at,
                label,
                source_type,
                account_id,
                account_name,
                total_count,
                friend_count,
                non_friend_count,
                sidebar_count,
            ),
        )
        analysis_id = cur.lastrowid

        cur.executemany(
            """
            INSERT INTO analysis_items (
                analysis_id, rank, friend_rank, fb_id, name, avatar_url, profile_url,
                is_friend, snippet, score_16173, sidebar_rank, availability_status,
                last_active_ts, is_recent_search
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    analysis_id,
                    x["rank"],
                    x.get("friend_rank"),
                    x["fb_id"],
                    x["name"],
                    x.get("avatar_url"),
                    x.get("profile_url"),
                    1 if x["is_friend"] else 0,
                    x.get("snippet"),
                    x.get("score_16173", 0.0),
                    x.get("sidebar_rank"),
                    x.get("availability_status"),
                    x.get("last_active_ts"),
                    1 if x.get("is_recent_search") else 0,
                )
                for x in items
            ],
        )
        conn.commit()

        row = conn.execute("SELECT * FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def list_analyses() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM analyses ORDER BY id DESC").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_analysis(analysis_id: int) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def rename_analysis(analysis_id: int, label: str) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("UPDATE analyses SET label = ? WHERE id = ?", (label, analysis_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_analysis(analysis_id: int) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM analyses WHERE id = ?", (analysis_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def get_analysis_items(
    analysis_id: int,
    friend_filter: str = "all",
    sort_by: str = "rank",
    sort_dir: str = "asc",
    search: str = "",
    offset: int = 0,
    limit: int = 150,
) -> Dict[str, Any]:
    conn = get_conn()
    try:
        where = ["analysis_id = ?"]
        params: List[Any] = [analysis_id]

        if friend_filter == "friends":
            where.append("is_friend = 1")
        elif friend_filter == "non_friends":
            where.append("is_friend = 0")

        if search.strip():
            q = f"%{search.strip()}%"
            where.append("(name LIKE ? OR fb_id LIKE ? OR IFNULL(snippet, '') LIKE ?)")
            params.extend([q, q, q])

        where_sql = " AND ".join(where)

        direction = "DESC" if sort_dir.lower() == "desc" else "ASC"
        order_map = {
            "rank": f"rank {direction}",
            "friend_rank": f"CASE WHEN friend_rank IS NULL THEN 1 ELSE 0 END, friend_rank {direction}, rank ASC",
            "score": f"score_16173 {direction}, rank ASC",
            "friends_first": f"is_friend DESC, score_16173 {direction}, rank ASC",
            "sidebar": f"CASE WHEN sidebar_rank IS NULL THEN 1 ELSE 0 END, sidebar_rank {direction}, rank ASC",
            "last_active": f"CASE WHEN last_active_ts IS NULL THEN 1 ELSE 0 END, last_active_ts {direction}, rank ASC",
            "name": f"name COLLATE NOCASE {direction}",
        }
        order_sql = order_map.get(sort_by, f"rank {direction}")

        total_filtered = conn.execute(
            f"SELECT COUNT(*) FROM analysis_items WHERE {where_sql}",
            params,
        ).fetchone()[0]

        rows = conn.execute(
            f"""
            SELECT * FROM analysis_items
            WHERE {where_sql}
            ORDER BY {order_sql}
            LIMIT ? OFFSET ?
            """,
            params + [limit, offset],
        ).fetchall()

        return {
            "total": total_filtered,
            "offset": offset,
            "limit": limit,
            "items": [dict(r) for r in rows],
        }
    finally:
        conn.close()


def get_history_trends(
    friend_filter: str = "all",
    min_appearances: int = 1,
    sort_by: str = "appearances",
    sort_dir: str = "desc",
    search: str = "",
    account_id: Optional[str] = None,
    offset: int = 0,
    limit: int = 150,
) -> Dict[str, Any]:
    conn = get_conn()
    try:
        acc_where = ""
        acc_params: List[Any] = []
        if account_id:
            acc_where = "WHERE a.account_id = ?"
            acc_params.append(account_id)
            total_analyses = conn.execute(
                "SELECT COUNT(*) FROM analyses WHERE account_id = ?",
                (account_id,),
            ).fetchone()[0]
        else:
            total_analyses = conn.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]

        if total_analyses == 0:
            return {
                "total_analyses": 0,
                "total": 0,
                "offset": offset,
                "limit": limit,
                "items": [],
            }

        rows = conn.execute(
            f"""
            SELECT
                ai.analysis_id,
                a.created_at,
                a.label AS analysis_label,
                ai.rank,
                ai.friend_rank,
                ai.fb_id,
                ai.name,
                ai.avatar_url,
                ai.profile_url,
                ai.is_friend,
                ai.snippet,
                ai.score_16173,
                ai.sidebar_rank,
                ai.last_active_ts,
                ai.is_recent_search
            FROM analysis_items ai
            JOIN analyses a ON a.id = ai.analysis_id
            {acc_where}
            ORDER BY ai.analysis_id ASC
            """,
            acc_params,
        ).fetchall()

        by_fb_id: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            fb_id = r["fb_id"]
            if fb_id not in by_fb_id:
                by_fb_id[fb_id] = {
                    "fb_id": fb_id,
                    "name": r["name"],
                    "avatar_url": r["avatar_url"],
                    "profile_url": r["profile_url"],
                    "is_friend": bool(r["is_friend"]),
                    "snippet": r["snippet"],
                    "ranks": [],
                    "friend_ranks": [],
                    "scores": [],
                    "sidebar_ranks": [],
                    "history": [],
                    "last_active_ts": r["last_active_ts"],
                    "recent_search_hits": 0,
                }
            rec = by_fb_id[fb_id]
            rec["name"] = r["name"]
            if r["avatar_url"]:
                rec["avatar_url"] = r["avatar_url"]
            if r["profile_url"]:
                rec["profile_url"] = r["profile_url"]
            rec["is_friend"] = bool(r["is_friend"])
            if r["snippet"]:
                rec["snippet"] = r["snippet"]
            if r["last_active_ts"] and (not rec["last_active_ts"] or r["last_active_ts"] > rec["last_active_ts"]):
                rec["last_active_ts"] = r["last_active_ts"]
            if r["is_recent_search"]:
                rec["recent_search_hits"] += 1

            rec["ranks"].append(r["rank"])
            if r["friend_rank"] is not None:
                rec["friend_ranks"].append(r["friend_rank"])
            rec["scores"].append(r["score_16173"] or 0.0)
            if r["sidebar_rank"] is not None:
                rec["sidebar_ranks"].append(r["sidebar_rank"])
            rec["history"].append(
                {
                    "analysis_id": r["analysis_id"],
                    "created_at": r["created_at"],
                    "label": r["analysis_label"],
                    "rank": r["rank"],
                    "friend_rank": r["friend_rank"],
                    "score_16173": r["score_16173"],
                    "sidebar_rank": r["sidebar_rank"],
                }
            )

        aggregated: List[Dict[str, Any]] = []
        search_q = search.strip().lower()
        for fb_id, rec in by_fb_id.items():
            appearances = len(rec["ranks"])
            if appearances < min_appearances:
                continue
            if friend_filter == "friends" and not rec["is_friend"]:
                continue
            if friend_filter == "non_friends" and rec["is_friend"]:
                continue
            if search_q:
                hay = f"{rec['name']} {fb_id} {rec['snippet'] or ''}".lower()
                if search_q not in hay:
                    continue

            avg_rank = round(sum(rec["ranks"]) / appearances, 2)
            best_rank = min(rec["ranks"])
            worst_rank = max(rec["ranks"])
            latest_rank = rec["ranks"][-1]
            prev_rank = rec["ranks"][-2] if appearances >= 2 else None
            rank_delta = (prev_rank - latest_rank) if prev_rank is not None else None

            avg_friend_rank = (
                round(sum(rec["friend_ranks"]) / len(rec["friend_ranks"]), 2)
                if rec["friend_ranks"]
                else None
            )
            latest_friend_rank = rec["friend_ranks"][-1] if rec["friend_ranks"] else None
            avg_score = round(sum(rec["scores"]) / appearances, 6)
            latest_score = rec["scores"][-1]

            aggregated.append(
                {
                    "fb_id": fb_id,
                    "name": rec["name"],
                    "avatar_url": rec["avatar_url"],
                    "profile_url": rec["profile_url"],
                    "is_friend": rec["is_friend"],
                    "snippet": rec["snippet"],
                    "appearances": appearances,
                    "appearance_rate": round(appearances / total_analyses * 100, 1),
                    "avg_rank": avg_rank,
                    "best_rank": best_rank,
                    "worst_rank": worst_rank,
                    "latest_rank": latest_rank,
                    "rank_delta": rank_delta,
                    "avg_friend_rank": avg_friend_rank,
                    "latest_friend_rank": latest_friend_rank,
                    "avg_score": avg_score,
                    "latest_score": latest_score,
                    "sidebar_hits": len(rec["sidebar_ranks"]),
                    "recent_search_hits": rec["recent_search_hits"],
                    "last_active_ts": rec["last_active_ts"],
                    "history": rec["history"],
                }
            )

        reverse = sort_dir.lower() == "desc"

        def sort_key(x: Dict[str, Any]):
            if sort_by == "appearances":
                return (x["appearances"], -x["avg_rank"]) if reverse else (x["appearances"], x["avg_rank"])
            if sort_by == "avg_rank":
                return (x["avg_rank"], -x["appearances"])
            if sort_by == "best_rank":
                return (x["best_rank"], x["avg_rank"])
            if sort_by == "latest_rank":
                return (x["latest_rank"], x["avg_rank"])
            if sort_by == "avg_score":
                return (x["avg_score"], x["appearances"])
            if sort_by == "latest_score":
                return (x["latest_score"], x["appearances"])
            if sort_by == "rank_delta":
                val = x["rank_delta"]
                if val is None:
                    return -999999 if reverse else 999999
                return val
            if sort_by == "name":
                return x["name"].lower()
            return (x["appearances"], -x["avg_rank"])

        aggregated.sort(key=sort_key, reverse=reverse)

        total_filtered = len(aggregated)
        page = aggregated[offset : offset + limit]

        return {
            "total_analyses": total_analyses,
            "total": total_filtered,
            "offset": offset,
            "limit": limit,
            "items": page,
        }
    finally:
        conn.close()
