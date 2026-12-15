"""Verify MongoDB Atlas connection and create all required indexes."""

import asyncio
import sys
from pathlib import Path

# Allow running this script directly from the project root (e:\trailbite)
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.db.mongodb import connect_to_mongo, close_mongo_connection
from app.db.indexes import ensure_indexes


async def main() -> None:
    settings = get_settings()
    print(f"Connecting to MongoDB Atlas database '{settings.MONGODB_DB_NAME}'...")

    try:
        db = await connect_to_mongo()
        print("SUCCESS: Connected and pinged MongoDB Atlas!")

        index_names = await ensure_indexes(db)
        print(f"SUCCESS: Verified {len(index_names)} indexes:")
        for name in index_names:
            print(f"  - {name}")

        collections = [
            "users",
            "restaurants",
            "menu_items",
            "orders",
            "driver_location_history",
            "admin_audit_logs",
        ]
        print("\nCurrent document counts:")
        for col in collections:
            count = await db[col].count_documents({})
            print(f"  - {col}: {count}")

    except Exception as exc:
        print(f"\nERROR: Could not connect to MongoDB Atlas.\nDetails: {exc}")
        print("\nQuick checklist:")
        print("  1. Did you paste your real MONGODB_URI into .env?")
        print("  2. Did you replace <db_password> in the URI (and URL-encode special chars)?")
        print("  3. Did you add your IP (or 0.0.0.0/0 for dev) in Atlas -> Network Access?")
        sys.exit(1)
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(main())
