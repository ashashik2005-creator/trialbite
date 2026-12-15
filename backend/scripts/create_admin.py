"""
Safely create an admin account interactively via terminal.
Prompts for the password using getpass (never shown on screen or passed in CLI args).
"""

import asyncio
from datetime import datetime, timezone
import getpass
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.indexes import ensure_indexes
from app.db.mongodb import close_mongo_connection, connect_to_mongo


async def create_admin_account(db, name: str, email: str, password: str) -> str:
    clean_name = name.strip()
    clean_email = email.strip().lower()
    if len(clean_name) < 2:
        raise ValueError("Name must be at least 2 characters.")
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise ValueError("Please enter a valid email address.")
    if len(password) < 10:
        raise ValueError("Admin password must be at least 10 characters long.")

    existing = await db.users.find_one({"email": clean_email}, {"_id": 1})
    if existing:
        raise ValueError(f"An account with email '{clean_email}' already exists.")

    now = datetime.now(timezone.utc)
    res = await db.users.insert_one(
        {
            "name": clean_name,
            "email": clean_email,
            "role": "admin",
            "phone": "",
            "password_hash": hash_password(password),
            "is_active": True,
            "is_email_verified": True,
            "created_at": now,
        }
    )
    return str(res.inserted_id)


async def main() -> None:
    settings = get_settings()
    print(f"Create TrailBite Admin in database '{settings.MONGODB_DB_NAME}'")
    print("-" * 50)

    name = input("Admin full name: ").strip()
    email = input("Admin email: ").strip().lower()
    password = getpass.getpass("Admin password (hidden, min 10 chars): ")
    confirm = getpass.getpass("Confirm password (hidden): ")

    if password != confirm:
        print("ERROR: Passwords do not match.")
        sys.exit(1)

    db = await connect_to_mongo()
    try:
        await ensure_indexes(db)
        admin_id = await create_admin_account(db, name, email, password)
        print(f"SUCCESS: Verified admin account created for {email} (id={admin_id}).")
    except ValueError as exc:
        print(f"ERROR: {exc}")
        sys.exit(1)
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(main())
