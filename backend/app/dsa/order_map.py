"""
Custom Hash Map (Separate Chaining + Auto-Resize) for O(1) active order lookup.

WHY A HASH MAP?
Every time a driver sends a GPS ping or a user opens Live Tracking, we need to fetch
the active order immediately by order_id or order_code without scanning a list or
hitting MongoDB unnecessarily. A Hash Map computes an array bucket index from the key
for O(1) average lookup, insertion, and deletion.

COMPLEXITY
- put / get / delete: O(1) average time (O(N) worst case if all keys collide).
- Resize:             Doubles capacity when load factor > 0.75 (amortized O(1) per put).
- Space:              O(N) for N active orders.
"""

from typing import Any, Iterable, Optional


class ActiveOrderHashMap:
    """
    Plain-Python hash table using separate chaining and dynamic resizing.
    Supports looking up active orders by their primary key (e.g. order_id or order_code).
    """

    def __init__(self, initial_capacity: int = 16) -> None:
        if initial_capacity < 4:
            initial_capacity = 4
        self._capacity = initial_capacity
        self._buckets: list[list[tuple[str, dict[str, Any]]]] = [[] for _ in range(self._capacity)]
        self._size = 0

    def __len__(self) -> int:
        return self._size

    def __contains__(self, key: str) -> bool:
        return self.get(key) is not None

    def _hash(self, key: str) -> int:
        """Deterministic FNV-1a style string hash mapped to [0, capacity - 1]."""
        h = 2166136261
        for ch in key:
            h ^= ord(ch)
            h = (h * 16777619) & 0xFFFFFFFF
        return h % self._capacity

    def _resize(self, new_capacity: int) -> None:
        old_items = self.items()
        self._capacity = new_capacity
        self._buckets = [[] for _ in range(self._capacity)]
        self._size = 0
        for key, value in old_items:
            self.put(key, value)

    def put(self, key: str, order_data: dict[str, Any]) -> None:
        """Insert or update an active order in O(1) average time."""
        if not key:
            raise ValueError("Hash map key cannot be empty")
        if (self._size + 1) / self._capacity > 0.75:
            self._resize(self._capacity * 2)

        idx = self._hash(key)
        bucket = self._buckets[idx]
        for i, (existing_key, _) in enumerate(bucket):
            if existing_key == key:
                bucket[i] = (key, order_data)
                return
        bucket.append((key, order_data))
        self._size += 1

    def get(self, key: str) -> Optional[dict[str, Any]]:
        """Retrieve an active order in O(1) average time, or None if missing."""
        if not key:
            return None
        idx = self._hash(key)
        for existing_key, value in self._buckets[idx]:
            if existing_key == key:
                return value
        return None

    def delete(self, key: str) -> bool:
        """Remove a completed/cancelled order from active memory in O(1) average time."""
        if not key:
            return False
        idx = self._hash(key)
        bucket = self._buckets[idx]
        for i, (existing_key, _) in enumerate(bucket):
            if existing_key == key:
                bucket.pop(i)
                self._size -= 1
                return True
        return False

    def items(self) -> list[tuple[str, dict[str, Any]]]:
        """Return all (key, order_data) pairs currently stored."""
        out: list[tuple[str, dict[str, Any]]] = []
        for bucket in self._buckets:
            out.extend(bucket)
        return out

    def values(self) -> list[dict[str, Any]]:
        """Return all active order dictionaries."""
        return [val for _, val in self.items()]

    def clear(self) -> None:
        self._buckets = [[] for _ in range(self._capacity)]
        self._size = 0

    def rebuild_from_records(
        self,
        records: Iterable[dict[str, Any]],
        key_field: str = "order_id",
    ) -> int:
        """
        Clear and repopulate the hash map from active MongoDB order records on startup.
        Returns the number of active orders loaded.
        """
        self.clear()
        count = 0
        for rec in records:
            key = str(rec.get(key_field, ""))
            if key:
                self.put(key, rec)
                count += 1
        return count
