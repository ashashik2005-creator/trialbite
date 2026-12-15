"""
Sliding-window rate limiter in plain Python using collections.deque.
Used to protect login, password reset, and email resend endpoints from brute force.
"""

from collections import defaultdict, deque
import time
from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """Tracks timestamps of recent events per key in O(1) amortized time."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, window_seconds: int, now: float) -> deque[float]:
        bucket = self._buckets[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def check(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
        detail: str | None = None,
    ) -> None:
        """Raise HTTP 429 if `key` has already reached `max_attempts` in the window."""
        now = time.monotonic()
        bucket = self._prune(key, window_seconds, now)
        if len(bucket) >= max_attempts:
            retry_after = max(1, int(window_seconds - (now - bucket[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=detail or f"Too many attempts. Please wait {retry_after} seconds and try again.",
                headers={"Retry-After": str(retry_after)},
            )

    def record(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
        detail: str | None = None,
    ) -> None:
        """Record an attempt timestamp, raising HTTP 429 if already at limit."""
        now = time.monotonic()
        bucket = self._prune(key, window_seconds, now)
        if len(bucket) >= max_attempts:
            retry_after = max(1, int(window_seconds - (now - bucket[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=detail or f"Too many attempts. Please wait {retry_after} seconds and try again.",
                headers={"Retry-After": str(retry_after)},
            )
        bucket.append(now)

    def reset(self, key: str) -> None:
        """Clear failed-attempt history for `key` (e.g., after successful login)."""
        self._buckets.pop(key, None)

    def clear_all(self) -> None:
        """Clear all tracked buckets (used between tests)."""
        self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request) -> str:
    """Extract client IP safely (respecting X-Forwarded-For behind a reverse proxy)."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
