"""Serve the account-only web build and API from the same HTTPS origin."""
import os
from pathlib import Path

from starlette.applications import Starlette
from starlette.responses import FileResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from main import app as api, lifespan

web = Path(__file__).resolve().parents[1] / "web"
domain = os.getenv("RAILWAY_PUBLIC_DOMAIN")
if domain:
    os.environ.setdefault("SENTINEL_ALLOWED_ORIGINS", "https://" + domain)
if not os.getenv("SENTINEL_ALLOWED_ORIGINS"):
    raise RuntimeError("Configure the public HTTPS origin before starting SENTINEL.")


async def index(request):
    return FileResponse(web / "index.html", headers={"Cache-Control": "no-cache"})


app = Starlette(
    lifespan=lambda _: lifespan(api),
    routes=[
        Mount("/api", app=api),
        *[Route(path, index) for path in ("/", "/login", "/dashboard")],
        Mount("/", app=StaticFiles(directory=web)),
    ],
)
