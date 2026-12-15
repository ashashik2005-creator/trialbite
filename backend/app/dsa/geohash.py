"""
Geohash spatial indexing & Haversine distance in plain Python.

WHY GEOHASH?
Instead of scanning every driver in the database and computing distance to each one,
a Geohash turns a 2D (latitude, longitude) coordinate into a short text prefix
like "9q8yy". Nearby drivers share the same prefix, so we can bucket drivers by
Geohash cell and inspect only the target cell + its 8 surrounding neighbor cells.

COMPLEXITY
- encode / decode_bounds / neighbors: O(p) time and space, where p is precision
  (typically p = 5 or 6, so effectively O(1)).
- find_nearest_drivers: O(N) to scan or O(k log k) when pre-bucketed, where k is
  the number of drivers in the 9 local cells (much smaller than total drivers N).
"""

import math
from dataclasses import dataclass
from typing import Iterable


_BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"
_BASE32_MAP = {ch: idx for idx, ch in enumerate(_BASE32)}

# Lookup tables used to shift a Geohash cell by 1 step in N/S/E/W directions.
_NEIGHBORS = {
    "right": {"even": "bc01fg45238967deuvhjyznpkmstqrwx", "odd": "p0r21436x8zb9dcf5h7kjnmqesgutwvy"},
    "left": {"even": "238967debc01fg45kmstqrwxuvhjyznp", "odd": "14365h7k9dcfesgujnmqp0r2twvyx8zb"},
    "top": {"even": "p0r21436x8zb9dcf5h7kjnmqesgutwvy", "odd": "bc01fg45238967deuvhjyznpkmstqrwx"},
    "bottom": {"even": "14365h7k9dcfesgujnmqp0r2twvyx8zb", "odd": "238967debc01fg45kmstqrwxuvhjyznp"},
}
_BORDERS = {
    "right": {"even": "bcfguvyz", "odd": "prxz"},
    "left": {"even": "0145hjnp", "odd": "028b"},
    "top": {"even": "prxz", "odd": "bcfguvyz"},
    "bottom": {"even": "028b", "odd": "0145hjnp"},
}


@dataclass(frozen=True)
class DriverCandidate:
    """Represents a driver evaluated for nearest-driver dispatch."""

    driver_id: str
    lat: float
    lng: float
    geohash: str
    distance_km: float
    matched_precision: int = 5


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in kilometers between two GPS points."""
    earth_radius_km = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * (math.sin(d_lambda / 2.0) ** 2)
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return earth_radius_km * c


def encode(lat: float, lng: float, precision: int = 6) -> str:
    """
    Encode (lat, lng) into a base-32 Geohash string of length `precision`.
    Alternates bisecting longitude (even bits) and latitude (odd bits).
    """
    if not (-90.0 <= lat <= 90.0):
        raise ValueError(f"Latitude must be in [-90, 90], got {lat}")
    if not (-180.0 <= lng <= 180.0):
        raise ValueError(f"Longitude must be in [-180, 180], got {lng}")
    if precision < 1 or precision > 12:
        raise ValueError("Precision must be between 1 and 12")

    lat_range = [-90.0, 90.0]
    lng_range = [-180.0, 180.0]
    bits = 0
    bit_count = 0
    is_even = True
    chars: list[str] = []

    while len(chars) < precision:
        if is_even:
            mid = (lng_range[0] + lng_range[1]) / 2.0
            if lng >= mid:
                bits = (bits << 1) | 1
                lng_range[0] = mid
            else:
                bits = bits << 1
                lng_range[1] = mid
        else:
            mid = (lat_range[0] + lat_range[1]) / 2.0
            if lat >= mid:
                bits = (bits << 1) | 1
                lat_range[0] = mid
            else:
                bits = bits << 1
                lat_range[1] = mid

        is_even = not is_even
        bit_count += 1
        if bit_count == 5:
            chars.append(_BASE32[bits])
            bits = 0
            bit_count = 0

    return "".join(chars)


def decode_bounds(geohash: str) -> tuple[tuple[float, float], tuple[float, float]]:
    """Return ((min_lat, max_lat), (min_lng, max_lng)) bounding box for a Geohash."""
    if not geohash:
        raise ValueError("Geohash cannot be empty")

    lat_range = [-90.0, 90.0]
    lng_range = [-180.0, 180.0]
    is_even = True

    for ch in geohash.lower():
        if ch not in _BASE32_MAP:
            raise ValueError(f"Invalid Geohash character: {ch}")
        val = _BASE32_MAP[ch]
        for mask in (16, 8, 4, 2, 1):
            if is_even:
                mid = (lng_range[0] + lng_range[1]) / 2.0
                if val & mask:
                    lng_range[0] = mid
                else:
                    lng_range[1] = mid
            else:
                mid = (lat_range[0] + lat_range[1]) / 2.0
                if val & mask:
                    lat_range[0] = mid
                else:
                    lat_range[1] = mid
            is_even = not is_even

    return (lat_range[0], lat_range[1]), (lng_range[0], lng_range[1])


def adjacent(geohash: str, direction: str) -> str:
    """Return the adjacent Geohash cell in `direction` ('top', 'bottom', 'left', 'right')."""
    if direction not in _NEIGHBORS:
        raise ValueError(f"Invalid direction: {direction}")
    gh = geohash.lower()
    last_char = gh[-1]
    parity = "even" if len(gh) % 2 == 0 else "odd"
    base = gh[:-1]

    if last_char in _BORDERS[direction][parity] and base:
        base = adjacent(base, direction)

    idx = _NEIGHBORS[direction][parity].index(last_char)
    return base + _BASE32[idx]


def neighbors(geohash: str) -> list[str]:
    """Return the 8 surrounding Geohash cells plus the center cell itself (9 total)."""
    north = adjacent(geohash, "top")
    south = adjacent(geohash, "bottom")
    east = adjacent(geohash, "right")
    west = adjacent(geohash, "left")
    return [
        geohash,
        north,
        south,
        east,
        west,
        adjacent(north, "right"),
        adjacent(north, "left"),
        adjacent(south, "right"),
        adjacent(south, "left"),
    ]


def find_nearest_drivers(
    target_lat: float,
    target_lng: float,
    drivers: Iterable[dict],
    precision: int = 6,
    min_precision: int = 3,
    limit: int = 5,
) -> list[DriverCandidate]:
    """
    Find the closest available drivers to (target_lat, target_lng).
    Each driver dict must have: {"driver_id": str, "lat": float, "lng": float, "is_available": bool}.

    Starts by checking the 9-cell Geohash neighborhood at `precision` (e.g. 6 ≈ 1.2km cell).
    If no available drivers are found in those 9 cells, progressively widens the search
    (precision - 1 down to `min_precision`, and finally all available drivers) instead of
    returning nothing.
    """
    available = [d for d in drivers if d.get("is_available", False)]
    if not available:
        return []

    seen_ids: set[str] = set()
    candidates: list[DriverCandidate] = []

    # Progressively widen Geohash cells until we gather up to `limit` drivers
    for p in range(precision, min_precision - 1, -1):
        target_hash = encode(target_lat, target_lng, precision=p)
        search_cells = set(neighbors(target_hash))
        for drv in available:
            did = str(drv["driver_id"])
            if did in seen_ids:
                continue
            drv_hash = encode(drv["lat"], drv["lng"], precision=p)
            if drv_hash in search_cells:
                seen_ids.add(did)
                candidates.append(
                    DriverCandidate(
                        driver_id=did,
                        lat=float(drv["lat"]),
                        lng=float(drv["lng"]),
                        geohash=drv_hash,
                        distance_km=round(haversine_km(target_lat, target_lng, drv["lat"], drv["lng"]), 4),
                        matched_precision=p,
                    )
                )
        if len(candidates) >= limit:
            break

    # Final safety fallback across all remaining available drivers if still below `limit`
    if len(candidates) < limit:
        for drv in available:
            did = str(drv["driver_id"])
            if did in seen_ids:
                continue
            seen_ids.add(did)
            candidates.append(
                DriverCandidate(
                    driver_id=did,
                    lat=float(drv["lat"]),
                    lng=float(drv["lng"]),
                    geohash=encode(drv["lat"], drv["lng"], precision=precision),
                    distance_km=round(haversine_km(target_lat, target_lng, drv["lat"], drv["lng"]), 4),
                    matched_precision=0,
                )
            )

    candidates.sort(key=lambda c: c.distance_km)
    return candidates[:limit]
