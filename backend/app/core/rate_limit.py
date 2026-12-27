import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


def extract_client_ip(request: Request, *, trusted_proxies: int = 1) -> str:
    """
    Extract the real client IP safely behind a reverse proxy (e.g. Render / Cloudflare).

    Reads from the RIGHT side of X-Forwarded-For (the hop appended by the trusted proxy)
    rather than the spoofable leftmost client-supplied value.
    """
    if trusted_proxies > 0:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            parts = [ip.strip() for ip in forwarded.split(",") if ip.strip()]
            if parts:
                idx = max(0, len(parts) - trusted_proxies)
                return parts[idx]

    return request.client.host if request.client else "unknown"


class SlidingWindowRateLimiter:
    """
    Two-tier in-memory sliding-window rate limiter:
    1. Per-IP burst limit (prevents single-client abuse; immune to leftmost XFF spoofing).
    2. Global safety quota across all clients (protects Gemini quota under distributed load).
    """

    def __init__(
        self,
        *,
        name: str,
        per_ip_max: int,
        per_ip_window_sec: float,
        global_max: int,
        global_window_sec: float,
        trusted_proxies: int = 1,
    ) -> None:
        self.name = name
        self.per_ip_max = per_ip_max
        self.per_ip_window_sec = per_ip_window_sec
        self.global_max = global_max
        self.global_window_sec = global_window_sec
        self.trusted_proxies = trusted_proxies
        self._ip_hits: dict[str, deque[float]] = defaultdict(deque)
        self._global_hits: deque[float] = deque()

    def reset(self) -> None:
        self._ip_hits.clear()
        self._global_hits.clear()

    def check(self, request: Request) -> None:
        now = time.monotonic()

        # 1. Global safety cap across all IPs
        while self._global_hits and (now - self._global_hits[0]) > self.global_window_sec:
            self._global_hits.popleft()
        if len(self._global_hits) >= self.global_max:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Global {self.name} quota temporarily reached. Please try again later.",
            )

        # 2. Per-IP sliding window using proxy-appended client IP
        client_ip = extract_client_ip(request, trusted_proxies=self.trusted_proxies)
        bucket = self._ip_hits[client_ip]
        while bucket and (now - bucket[0]) > self.per_ip_window_sec:
            bucket.popleft()
        if len(bucket) >= self.per_ip_max:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Rate limit exceeded for {self.name} "
                    f"({self.per_ip_max} requests per {int(self.per_ip_window_sec)}s). "
                    "Please wait a moment."
                ),
            )

        bucket.append(now)
        self._global_hits.append(now)


copilot_rate_limiter = SlidingWindowRateLimiter(
    name="Copilot",
    per_ip_max=15,
    per_ip_window_sec=60.0,
    global_max=120,
    global_window_sec=3600.0,
)

review_write_rate_limiter = SlidingWindowRateLimiter(
    name="review actions",
    per_ip_max=30,
    per_ip_window_sec=60.0,
    global_max=300,
    global_window_sec=3600.0,
)
