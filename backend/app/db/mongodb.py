"""MongoDB Atlas async connection manager using PyMongo's AsyncMongoClient."""

from typing import TYPE_CHECKING, Any, Optional
import certifi
from pymongo import AsyncMongoClient

if TYPE_CHECKING:
    from pymongo.asynchronous.database import AsyncDatabase
else:
    AsyncDatabase = Any

from app.core.config import get_settings


class MongoManager:
    """Holds the single shared AsyncMongoClient for the whole application."""

    client: Optional[AsyncMongoClient] = None
    db: Optional[AsyncDatabase] = None


mongo = MongoManager()


async def connect_to_mongo() -> AsyncDatabase:
    """Open the MongoDB Atlas connection and verify it responds to ping."""
    if mongo.db is not None:
        return mongo.db

    settings = get_settings()
    uri_lower = settings.MONGODB_URI.lower()
    tls_kwargs: dict[str, Any] = (
        {"tlsCAFile": certifi.where()}
        if ("mongodb+srv://" in uri_lower or "tls=true" in uri_lower or "ssl=true" in uri_lower)
        else {}
    )
    mongo.client = AsyncMongoClient(
        settings.MONGODB_URI,
        serverSelectionTimeoutMS=8000,
        **tls_kwargs,
    )
    # Verify the Atlas cluster is reachable right away
    await mongo.client.admin.command("ping")
    mongo.db = mongo.client[settings.MONGODB_DB_NAME]
    return mongo.db


async def close_mongo_connection() -> None:
    """Cleanly close the MongoDB client when the server stops."""
    if mongo.client is not None:
        await mongo.client.close()
        mongo.client = None
        mongo.db = None


def get_db() -> AsyncDatabase:
    """Return the active database instance for FastAPI route dependencies."""
    if mongo.db is None:
        raise RuntimeError("Database is not connected. Call connect_to_mongo() first.")
    return mongo.db
