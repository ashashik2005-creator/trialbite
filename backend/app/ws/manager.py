"""WebSocket room manager for real-time order status and live scooter GPS broadcasts."""

from collections import defaultdict
from fastapi import WebSocket


class OrderWebSocketManager:
    """Tracks active WebSocket subscribers per order_id room."""

    def __init__(self) -> None:
        self._rooms: dict[str, set[WebSocket]] = defaultdict(set)

    def add_connection(self, order_id: str, websocket: WebSocket) -> None:
        """Register an already-accepted WebSocket in an order room."""
        self._rooms[order_id].add(websocket)

    def disconnect(self, order_id: str, websocket: WebSocket) -> None:
        """Remove a closed WebSocket and clean up empty rooms."""
        room = self._rooms.get(order_id)
        if not room:
            return
        room.discard(websocket)
        if not room:
            self._rooms.pop(order_id, None)

    def room_size(self, order_id: str) -> int:
        return len(self._rooms.get(order_id, ()))

    async def broadcast(self, order_id: str, event_type: str, payload: dict) -> None:
        """Send a JSON event to every authorized listener watching `order_id`."""
        room = list(self._rooms.get(order_id, ()))
        if not room:
            return

        message = {"event": event_type, "order_id": order_id, "data": payload}
        stale: list[WebSocket] = []
        for ws in room:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)

        for ws in stale:
            self.disconnect(order_id, ws)


ws_manager = OrderWebSocketManager()
