"""Admin endpoints: full visibility, analytics summary, and audited order overrides."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import require_roles
from app.db.mongodb import get_db
from app.dsa.order_state import InvalidTransitionError, OrderStateMachine
from app.models.schemas import AdminDisputeAddressRequest, AdminOverrideRequest
from app.services.ownership import get_order_or_404, parse_object_id, sanitize_order_for_role
from app.services.runtime import runtime, serialize_doc, sync_order_in_memory
from app.ws.manager import ws_manager


router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/orders")
async def admin_list_orders(
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    docs = await db.orders.find({}).sort("created_at", -1).to_list(length=200)
    masked = [sanitize_order_for_role(d, current_user) for d in serialize_doc(docs)]
    return {"orders": masked, "active_hashmap_count": len(runtime.active_orders)}


@router.post("/orders/{order_id}/dispute-address")
async def admin_reveal_dispute_address(
    order_id: str,
    body: AdminDisputeAddressRequest,
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    """Reveal full delivery address for an order dispute and record an audit log entry."""
    order_doc = await get_order_or_404(db, order_id)
    now = datetime.now(timezone.utc)
    admin_oid = parse_object_id(current_user["id"], "admin_id")
    audit_doc = {
        "action": "admin_address_dispute_view",
        "order_id": order_doc["_id"],
        "order_code": order_doc.get("order_code", order_id),
        "admin_id": admin_oid,
        "admin_email": current_user["email"],
        "old_status": order_doc.get("status", ""),
        "new_status": order_doc.get("status", ""),
        "reason": body.reason.strip(),
        "created_at": now,
    }
    res = await db.admin_audit_logs.insert_one(audit_doc)
    audit_doc["_id"] = res.inserted_id
    return {
        "order_id": order_id,
        "order_code": order_doc.get("order_code", order_id),
        "delivery_address": serialize_doc(order_doc.get("delivery_address", {})),
        "audit_log": serialize_doc(audit_doc),
    }


@router.get("/users")
async def admin_list_users(
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    docs = await db.users.find({}, {"password_hash": 0}).sort("created_at", -1).to_list(length=200)
    return {"users": serialize_doc(docs)}


@router.get("/audit-logs")
async def admin_list_audit_logs(
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    docs = await db.admin_audit_logs.find({}).sort("created_at", -1).to_list(length=100)
    return {"audit_logs": serialize_doc(docs)}


@router.post("/orders/{order_id}/override")
async def admin_override_order_status(
    order_id: str,
    body: AdminOverrideRequest,
    current_user: dict = Depends(require_roles("admin")),
    db=Depends(get_db),
):
    """
    Allow an admin to manually override any order's status in emergencies.
    Logs who, when, old status, new status, and reason into `admin_audit_logs`,
    keeps ActiveOrderHashMap in sync with MongoDB, and notifies WebSocket listeners.
    """
    order_doc = await get_order_or_404(db, order_id)
    old_status = order_doc["status"]

    try:
        OrderStateMachine.validate_admin_override(
            old_status, body.new_status, current_user["role"], body.reason
        )
    except InvalidTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    admin_oid = parse_object_id(current_user["id"], "admin_id")
    clean_reason = body.reason.strip()

    history_entry = {
        "status": body.new_status,
        "changed_by": admin_oid,
        "role": "admin",
        "timestamp": now,
        "note": f"Admin override: {clean_reason}",
    }

    update_fields: dict = {"status": body.new_status, "updated_at": now}
    if body.new_status in {"Delivered", "Cancelled"}:
        update_fields["eta_minutes"] = 0

    await db.orders.update_one(
        {"_id": order_doc["_id"]},
        {"$set": update_fields, "$push": {"status_history": history_entry}},
    )

    # Record permanent audit log entry
    audit_doc = {
        "action": "order_status_override",
        "order_id": order_doc["_id"],
        "order_code": order_doc.get("order_code", order_id),
        "admin_id": admin_oid,
        "admin_email": current_user["email"],
        "old_status": old_status,
        "new_status": body.new_status,
        "reason": clean_reason,
        "created_at": now,
    }
    audit_res = await db.admin_audit_logs.insert_one(audit_doc)
    audit_doc["_id"] = audit_res.inserted_id

    updated_doc = await db.orders.find_one({"_id": order_doc["_id"]})
    serialized = sync_order_in_memory(updated_doc)

    await ws_manager.broadcast(
        order_id,
        "status_changed",
        {
            "status": body.new_status,
            "eta_minutes": serialized.get("eta_minutes", 0),
            "order": serialized,
            "admin_override": True,
        },
    )

    return {"order": serialized, "audit_log": serialize_doc(audit_doc)}
