from collections import defaultdict, deque
from threading import Lock
import time


class SlidingWindowRateLimiter:
    """Thread-safe in-memory rate limiter with stale bucket cleanup."""

    def __init__(self, max_requests: int = 30, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                return False
            bucket.append(now)
            if len(self._hits) > 2048:
                stale = [
                    k for k, timestamps in self._hits.items()
                    if not timestamps or timestamps[-1] <= cutoff
                ]
                for k in stale:
                    del self._hits[k]
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


public_tracking_rate_limiter = SlidingWindowRateLimiter(
    max_requests=30,
    window_seconds=60,
)
auth_rate_limiter = SlidingWindowRateLimiter(
    max_requests=45,
    window_seconds=60,
)
moderation_rate_limiter = SlidingWindowRateLimiter(
    max_requests=20,
    window_seconds=60,
)
