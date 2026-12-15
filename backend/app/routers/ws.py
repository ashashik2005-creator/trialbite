"""Authenticated, ownership-checked WebSocket endpoint for live order tracking."""

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.core.security import decode_access_token
from app.db.mongodb import get_db
from app.services.ownership import can_user_view_order, parse_object_id
from app.services.runtime import serialize_doc
from app.ws.manager import ws_manager


router = APIRouter(tags=["WebSockets"])


@router.websocket("/ws/orders/{order_id}")
async def order_tracking_socket(
    websocket: WebSocket,
    order_id: str,
    token: str = Query(default=""),
):
    """
    Live tracking WebSocket for a single order.
    Verifies BOTH JWT authentication and order ownership BEFORE accepting or streaming.
    """
    if not token:
        await websocket.close(code=4401, reason="Missing authentication token")
        return

    try:
        payload = decode_access_token(token)
        user = {
            "id": str(payload["sub"]),
            "email": str(payload["email"]),
            "role": str(payload["role"]),
            "name": str(payload.get("name", "")),
        }
        oid = parse_object_id(order_id, "order_id")
    except HTTPException:
        await websocket.close(code=4401, reason="Invalid token or order ID")
        return

    db = get_db()
    order_doc = await db.orders.find_one({"_id": oid})
    if not order_doc:
        await websocket.close(code=4404, reason="Order not found")
        return

    allowed = await can_user_view_order(db, order_doc, user)
    if not allowed:
        await websocket.close(code=4403, reason="Forbidden: not authorized for this order")
        return

    await websocket.accept()
    ws_manager.add_connection(order_id, websocket)

    try:
        # Send immediate initial snapshot so the map & timeline render right away
        driver_location = None
        if order_doc.get("driver_id"):
            drv = await db.users.find_one({"_id": order_doc["driver_id"]}, {"name": 1, "driver_profile": 1})
            if drv and drv.get("driver_profile"):
                coords = drv["driver_profile"]["current_location"]["coordinates"]
                driver_location = {
                    "lat": coords[1],
                    "lng": coords[0],
                    "driver_name": drv.get("name", "Rider"),
                }

        await websocket.send_json(
            {
                "event": "snapshot",
                "order_id": order_id,
                "data": {
                    "order": serialize_doc(order_doc),
                    "driver_location": driver_location,
                },
            }
        )

        while True:
            # Keep connection alive; ignore client heartbeat text
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(order_id, websocket)
    except Exception:
        ws_manager.disconnect(order_id, websocket)
