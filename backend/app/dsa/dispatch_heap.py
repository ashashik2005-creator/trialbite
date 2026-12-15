"""
Binary Min-Heap for order dispatch priority in plain Python.

WHY A MIN-HEAP?
When multiple orders are waiting for a rider, we shouldn't sort the whole list on
every new order. A Binary Min-Heap keeps the single most urgent order at index 0
at all times so peeking is O(1) and inserting/removing is O(log N).

PRIORITY RULE (lower score = higher urgency):
  score = created_epoch_seconds - prep_ready_boost - express_boost
Older orders naturally have smaller timestamps, and orders already marked "Preparing"
or Express get boosted ahead so hot food never sits idle.

COMPLEXITY
- push / pop / remove: O(log N) time
- peek:                O(1) time
- Space:               O(N) for heap list + index lookup dictionary
"""

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class DispatchTask:
    """An order waiting in the dispatch priority queue."""

    order_id: str
    order_code: str
    priority_score: float
    created_epoch: float
    status: str
    is_express: bool = False


def compute_priority_score(
    created_epoch: float,
    status: str = "Placed",
    is_express: bool = False,
) -> float:
    """
    Compute dispatch priority score (smaller number = dispatched sooner).
    - Base is creation Unix timestamp (older orders have smaller numbers).
    - 'Preparing' gets a 180s boost over 'Accepted'/'Placed' so ready kitchens pair first.
    - Express orders get a 300s boost.
    """
    boost = 0.0
    if status == "Preparing":
        boost += 180.0
    elif status == "Accepted":
        boost += 60.0
    if is_express:
        boost += 300.0
    return created_epoch - boost


class OrderDispatchHeap:
    """Custom Binary Min-Heap with O(log N) push, pop, and removal by order_id."""

    def __init__(self) -> None:
        self._heap: list[DispatchTask] = []
        self._pos: dict[str, int] = {}  # order_id -> index in _heap

    def __len__(self) -> int:
        return len(self._heap)

    def _swap(self, i: int, j: int) -> None:
        self._heap[i], self._heap[j] = self._heap[j], self._heap[i]
        self._pos[self._heap[i].order_id] = i
        self._pos[self._heap[j].order_id] = j

    def _sift_up(self, idx: int) -> None:
        while idx > 0:
            parent = (idx - 1) // 2
            if self._heap[idx].priority_score < self._heap[parent].priority_score:
                self._swap(idx, parent)
                idx = parent
            else:
                break

    def _sift_down(self, idx: int) -> None:
        n = len(self._heap)
        while True:
            smallest = idx
            left = 2 * idx + 1
            right = 2 * idx + 2
            if left < n and self._heap[left].priority_score < self._heap[smallest].priority_score:
                smallest = left
            if right < n and self._heap[right].priority_score < self._heap[smallest].priority_score:
                smallest = right
            if smallest != idx:
                self._swap(idx, smallest)
                idx = smallest
            else:
                break

    def push(self, task: DispatchTask) -> None:
        """Insert a task or update its priority if order_id already exists."""
        if task.order_id in self._pos:
            idx = self._pos[task.order_id]
            old_score = self._heap[idx].priority_score
            self._heap[idx] = task
            if task.priority_score < old_score:
                self._sift_up(idx)
            else:
                self._sift_down(idx)
            return

        idx = len(self._heap)
        self._heap.append(task)
        self._pos[task.order_id] = idx
        self._sift_up(idx)

    def peek(self) -> Optional[DispatchTask]:
        """Return the most urgent task without removing it in O(1)."""
        return self._heap[0] if self._heap else None

    def pop(self) -> Optional[DispatchTask]:
        """Remove and return the most urgent task in O(log N)."""
        if not self._heap:
            return None
        top = self._heap[0]
        last = self._heap.pop()
        del self._pos[top.order_id]

        if self._heap:
            self._heap[0] = last
            self._pos[last.order_id] = 0
            self._sift_down(0)
        return top

    def remove(self, order_id: str) -> bool:
        """Remove an arbitrary order (e.g. cancelled or already picked up) in O(log N)."""
        if order_id not in self._pos:
            return False
        idx = self._pos[order_id]
        last = self._heap.pop()
        del self._pos[order_id]

        if idx < len(self._heap):
            self._heap[idx] = last
            self._pos[last.order_id] = idx
            self._sift_up(idx)
            self._sift_down(idx)
        return True

    def to_sorted_list(self) -> list[DispatchTask]:
        """Return a non-destructive sorted snapshot for dashboard display: O(N log N)."""
        return sorted(self._heap, key=lambda t: t.priority_score)
