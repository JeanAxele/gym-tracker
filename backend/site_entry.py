from pathlib import Path

from fastapi import Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from app.main import app

dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"

class Frontend(StaticFiles):
    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as error:
            request = Request(scope)
            if (error.status_code == 404
                    and not request.url.path.startswith("/api/")
                    and "text/html" in request.headers.get("accept", "")):
                return FileResponse(dist / "index.html")
            raise

app.mount("/", Frontend(directory=dist, html=True))
