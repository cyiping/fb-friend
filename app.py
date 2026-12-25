import os
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import database
from fb_parser import parse_facebook_source

app = FastAPI(title="FB Friend Offline Analyzer", version="1.0.0")

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.on_event("startup")
def on_startup() -> None:
    database.init_db()


@app.get("/")
def index():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


class PasteAnalyzeRequest(BaseModel):
    html: str
    label: Optional[str] = None


class RenameRequest(BaseModel):
    label: str


@app.post("/api/analyze/paste")
def analyze_paste(req: PasteAnalyzeRequest):
    try:
        parsed = parse_facebook_source(req.html)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    label = (req.label or "").strip() or "貼上原始碼分析"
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
    raw_bytes = await file.read()
    try:
        html_text = raw_bytes.decode("utf-8", errors="replace")
    except Exception:
        raise HTTPException(status_code=400, detail="無法以 UTF-8 讀取上傳檔案。")

    try:
        parsed = parse_facebook_source(html_text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    final_label = (label or "").strip() or (file.filename or "上傳原始碼分析")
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
        raise HTTPException(status_code=404, detail="找不到該筆分析紀錄。")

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
    label = req.label.strip()
    if not label:
        raise HTTPException(status_code=400, detail="名稱不能為空。")
    ok = database.rename_analysis(analysis_id, label)
    if not ok:
        raise HTTPException(status_code=404, detail="找不到該筆分析紀錄。")
    return {"ok": True, "label": label}


@app.delete("/api/analyses/{analysis_id}")
def delete_analysis(analysis_id: int):
    ok = database.delete_analysis(analysis_id)
    if not ok:
        raise HTTPException(status_code=404, detail="找不到該筆分析紀錄。")
    return {"ok": True}


@app.get("/api/trends")
def get_trends(
    friend_filter: str = Query("all", pattern="^(all|friends|non_friends)$"),
    min_appearances: int = Query(1, ge=1),
    sort_by: str = Query("appearances"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    search: str = Query(""),
    offset: int = Query(0, ge=0),
    limit: int = Query(150, ge=1, le=1000),
):
    return database.get_history_trends(
        friend_filter=friend_filter,
        min_appearances=min_appearances,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        offset=offset,
        limit=limit,
    )
