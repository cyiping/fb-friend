import mimetypes
import os
import secrets
from contextlib import asynccontextmanager
from typing import Optional
from urllib.parse import urlparse

# Guard against broken Windows registry MIME mappings (e.g. .js -> text/plain) breaking nosniff
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import database
from fb_parser import parse_facebook_source

MAX_SOURCE_BYTES = 30 * 1024 * 1024  # 30 MB hard limit
APP_TOKEN = secrets.token_urlsafe(32)
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
ALLOWED_ORIGIN_HOSTS = {"127.0.0.1", "localhost"}

CSP_HEADER = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' https://*.fbcdn.net data:; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'none'; "
    "object-src 'none'"
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    database.init_db()
    yield


app = FastAPI(title="FB Friend Offline Analyzer", version="1.1.0", lifespan=lifespan)

# Defend against DNS Rebinding attacks
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost"],
)


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    path = request.url.path

    # Protect all /api/* endpoints with per-launch random token + Origin check (blocks CSRF & cross-site reads)
    if path.startswith("/api/"):
        origin = request.headers.get("origin")
        if origin:
            parsed_origin = urlparse(origin)
            if (parsed_origin.hostname or "").lower() not in ALLOWED_ORIGIN_HOSTS:
                return JSONResponse(status_code=403, content={"detail": "FORBIDDEN_ORIGIN"})

        token = request.headers.get("x-app-token", "")
        if not token or not secrets.compare_digest(token, APP_TOKEN):
            return JSONResponse(status_code=403, content={"detail": "INVALID_APP_TOKEN"})

        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_SOURCE_BYTES:
            return JSONResponse(status_code=413, content={"detail": "PAYLOAD_TOO_LARGE"})

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = CSP_HEADER
    if path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", response_class=HTMLResponse)
def index():
    html_path = os.path.join(STATIC_DIR, "index.html")
    with open(html_path, "r", encoding="utf-8") as f:
        html = f.read().replace("__APP_TOKEN__", APP_TOKEN)
    return HTMLResponse(content=html, headers={"Cache-Control": "no-store"})


class PasteAnalyzeRequest(BaseModel):
    html: str
    label: Optional[str] = None


class RenameRequest(BaseModel):
    label: str


@app.post("/api/analyze/paste")
def analyze_paste(req: PasteAnalyzeRequest):
    if len(req.html.encode("utf-8", errors="ignore")) > MAX_SOURCE_BYTES:
        raise HTTPException(status_code=413, detail="PAYLOAD_TOO_LARGE")

    try:
        parsed = parse_facebook_source(req.html)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    label = (req.label or "").strip()[:120] or "Paste Snapshot"
    analysis = database.save_analysis(
        label=label,
        source_type="paste",
        account_id=parsed["account_id"],
        account_name=parsed["account_name"],
        items=parsed["items"],
        sidebar_count=parsed["sidebar_count"],
    )
    return {"analysis": analysis}


@app.post("/api/analyze/upload")
async def analyze_upload(
    file: UploadFile = File(...),
    label: Optional[str] = Form(None),
):
    raw_bytes = await file.read(MAX_SOURCE_BYTES + 1)
    if len(raw_bytes) > MAX_SOURCE_BYTES:
        raise HTTPException(status_code=413, detail="PAYLOAD_TOO_LARGE")

    try:
        html_text = raw_bytes.decode("utf-8", errors="replace")
    except Exception:
        raise HTTPException(status_code=400, detail="INVALID_ENCODING")

    try:
        parsed = parse_facebook_source(html_text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    safe_filename = os.path.basename(file.filename or "")[:120]
    final_label = (label or "").strip()[:120] or safe_filename or "Upload Snapshot"
    analysis = database.save_analysis(
        label=final_label,
        source_type="upload",
        account_id=parsed["account_id"],
        account_name=parsed["account_name"],
        items=parsed["items"],
        sidebar_count=parsed["sidebar_count"],
    )
    return {"analysis": analysis}


@app.get("/api/analyses")
def list_analyses():
    return {"analyses": database.list_analyses()}


@app.get("/api/analyses/{analysis_id}")
def get_analysis_detail(
    analysis_id: int,
    friend_filter: str = Query("all", pattern="^(all|friends|non_friends)$"),
    sort_by: str = Query("rank"),
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
    search: str = Query(""),
    offset: int = Query(0, ge=0),
    limit: int = Query(150, ge=1, le=1000),
):
    analysis = database.get_analysis(analysis_id)
    if not analysis:
        raise HTTPException(status_code=404, detail="NOT_FOUND")

    result = database.get_analysis_items(
        analysis_id=analysis_id,
        friend_filter=friend_filter,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        offset=offset,
        limit=limit,
    )
    return {
        "analysis": analysis,
        **result,
    }


@app.patch("/api/analyses/{analysis_id}")
def rename_analysis(analysis_id: int, req: RenameRequest):
    label = req.label.strip()[:120]
    if not label:
        raise HTTPException(status_code=400, detail="EMPTY_LABEL")
    ok = database.rename_analysis(analysis_id, label)
    if not ok:
        raise HTTPException(status_code=404, detail="NOT_FOUND")
    return {"ok": True, "label": label}


@app.delete("/api/analyses/{analysis_id}")
def delete_analysis(analysis_id: int):
    ok = database.delete_analysis(analysis_id)
    if not ok:
        raise HTTPException(status_code=404, detail="NOT_FOUND")
    return {"ok": True}


@app.get("/api/trends")
def get_trends(
    friend_filter: str = Query("all", pattern="^(all|friends|non_friends)$"),
    min_appearances: int = Query(1, ge=1),
    sort_by: str = Query("appearances"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    search: str = Query(""),
    account_id: Optional[str] = Query(None),
    offset: int = Query(0, ge=0),
    limit: int = Query(150, ge=1, le=1000),
):
    return database.get_history_trends(
        friend_filter=friend_filter,
        min_appearances=min_appearances,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        account_id=account_id,
        offset=offset,
        limit=limit,
    )
