from fastapi import APIRouter
from api import get_users

router = APIRouter(prefix="/api")


@router.get("/users")
async def list_users():
    """Return all users via API."""
    return get_users()


@router.post("/users")
async def create_user():
    """Create a new user."""
    return {}
