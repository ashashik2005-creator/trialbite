"""
Dijkstra and A* shortest-time road routing & ETA engine in plain Python.

WHY DIJKSTRA & A*?
- Straight-line distance ignores one-way grids, intersections, and street speeds.
- Dijkstra finds the guaranteed fastest path from restaurant to customer on a weighted
  road graph by expanding the lowest-cost intersection first.
- A* adds an admissible straight-line time heuristic (distance / max_network_speed)
  so it aims toward the destination and typically explores fewer nodes than Dijkstra
  while still guaranteeing the exact same optimal ETA.

COMPLEXITY
- Dijkstra: O((V + E) log V) time, O(V) space using a binary min-heap.
- A*:       O((V + E) log V) worst-case time, O(V) space; typically visits far fewer
            nodes than Dijkstra on spatial street graphs.
"""

import heapq
import math
from dataclasses import dataclass
from typing import Optional

from app.dsa.geohash import haversine_km


@dataclass(frozen=True)
class RoadNode:
    """An intersection or waypoint on the city street map."""

    node_id: str
    lat: float
    lng: float
    label: str = ""


@dataclass(frozen=True)
class RoadEdge:
    """A directed road segment between two intersections."""

    to_node: str
    distance_km: float
    speed_kmh: float

    @property
    def travel_minutes(self) -> float:
        return (self.distance_km / self.speed_kmh) * 60.0


@dataclass(frozen=True)
class RouteResult:
    """Output of Dijkstra or A* routing."""

    algorithm: str
    path: list[str]
    coordinates: list[tuple[float, float]]
    total_distance_km: float
    eta_minutes: float
    nodes_visited: int


class RoadGraph:
    """Weighted adjacency-list graph representing city roads."""

    def __init__(self) -> None:
        self.nodes: dict[str, RoadNode] = {}
        self.adj: dict[str, list[RoadEdge]] = {}
        self.max_speed_kmh: float = 1.0

    def add_node(self, node_id: str, lat: float, lng: float, label: str = "") -> None:
        self.nodes[node_id] = RoadNode(node_id=node_id, lat=lat, lng=lng, label=label)
        self.adj.setdefault(node_id, [])

    def add_road(
        self,
        from_id: str,
        to_id: str,
        speed_kmh: float = 28.0,
        bidirectional: bool = True,
        distance_km: Optional[float] = None,
    ) -> None:
        if from_id not in self.nodes or to_id not in self.nodes:
            raise KeyError(f"Both nodes must exist before adding road: {from_id} -> {to_id}")
        if speed_kmh <= 0:
            raise ValueError("Road speed must be positive")

        a, b = self.nodes[from_id], self.nodes[to_id]
        dist = distance_km if distance_km is not None else max(haversine_km(a.lat, a.lng, b.lat, b.lng), 0.01)

        self.adj[from_id].append(RoadEdge(to_node=to_id, distance_km=dist, speed_kmh=speed_kmh))
        if bidirectional:
            self.adj[to_id].append(RoadEdge(to_node=from_id, distance_km=dist, speed_kmh=speed_kmh))

        if speed_kmh > self.max_speed_kmh:
            self.max_speed_kmh = speed_kmh

    def snap_to_nearest_node(self, lat: float, lng: float) -> str:
        """Return the closest RoadNode ID to an arbitrary GPS point."""
        if not self.nodes:
            raise ValueError("RoadGraph has no nodes")
        best_id = ""
        best_dist = math.inf
        for node_id, node in self.nodes.items():
            d = haversine_km(lat, lng, node.lat, node.lng)
            if d < best_dist:
                best_dist = d
                best_id = node_id
        return best_id

    def _heuristic_minutes(self, node_id: str, goal_id: str) -> float:
        """
        Admissible lower-bound estimate of travel time (minutes) from node_id to goal_id.
        Straight-line distance divided by the fastest road speed in the network can never
        overestimate actual road time, guaranteeing A* finds the true optimum.
        """
        u, g = self.nodes[node_id], self.nodes[goal_id]
        straight_km = haversine_km(u.lat, u.lng, g.lat, g.lng)
        return (straight_km / self.max_speed_kmh) * 60.0

    def _reconstruct_path(self, came_from: dict[str, Optional[str]], goal_id: str) -> tuple[list[str], float]:
        path: list[str] = []
        curr: Optional[str] = goal_id
        while curr is not None:
            path.append(curr)
            curr = came_from.get(curr)
        path.reverse()

        total_dist = 0.0
        for i in range(len(path) - 1):
            u, v = path[i], path[i + 1]
            # Pick the shortest-time edge matching u -> v
            matching = [e for e in self.adj[u] if e.to_node == v]
            best_edge = min(matching, key=lambda e: e.travel_minutes)
            total_dist += best_edge.distance_km
        return path, total_dist

    def dijkstra(self, start_id: str, goal_id: str) -> RouteResult:
        """Find the fastest path from start_id to goal_id using Dijkstra's algorithm."""
        return self._search(start_id, goal_id, use_heuristic=False)

    def astar(self, start_id: str, goal_id: str) -> RouteResult:
        """Find the fastest path from start_id to goal_id using A* search."""
        return self._search(start_id, goal_id, use_heuristic=True)

    def _search(self, start_id: str, goal_id: str, use_heuristic: bool) -> RouteResult:
        if start_id not in self.nodes or goal_id not in self.nodes:
            raise KeyError(f"Unknown node ID: start={start_id}, goal={goal_id}")

        algo_name = "astar" if use_heuristic else "dijkstra"
        # Heap items: (f_score, g_score, node_id)
        open_heap: list[tuple[float, float, str]] = [(0.0, 0.0, start_id)]
        g_score: dict[str, float] = {start_id: 0.0}
        came_from: dict[str, Optional[str]] = {start_id: None}
        closed: set[str] = set()
        nodes_visited = 0

        while open_heap:
            _, current_g, current = heapq.heappop(open_heap)
            if current in closed:
                continue
            closed.add(current)
            nodes_visited += 1

            if current == goal_id:
                path, total_dist = self._reconstruct_path(came_from, goal_id)
                coords = [(self.nodes[nid].lat, self.nodes[nid].lng) for nid in path]
                return RouteResult(
                    algorithm=algo_name,
                    path=path,
                    coordinates=coords,
                    total_distance_km=round(total_dist, 3),
                    eta_minutes=round(current_g, 2),
                    nodes_visited=nodes_visited,
                )

            for edge in self.adj.get(current, []):
                nxt = edge.to_node
                if nxt in closed:
                    continue
                tentative_g = current_g + edge.travel_minutes
                if tentative_g < g_score.get(nxt, math.inf):
                    g_score[nxt] = tentative_g
                    came_from[nxt] = current
                    h = self._heuristic_minutes(nxt, goal_id) if use_heuristic else 0.0
                    heapq.heappush(open_heap, (tentative_g + h, tentative_g, nxt))

        raise ValueError(f"No route found between '{start_id}' and '{goal_id}'")


DEMO_MAP_CENTER = (12.9716, 77.6190)  # Bengaluru (MG Road / Indiranagar / Koramangala)


def build_bengaluru_demo_graph() -> RoadGraph:
    """
    Build a connected street-intersection graph covering Bengaluru's Indiranagar,
    MG Road, Ulsoor, Domlur, Koramangala, and HSR Layout around our 4 seeded kitchens.
    """
    graph = RoadGraph()
    intersections = [
        ("indiranagar_100ft", 12.9784, 77.6408, "Indiranagar 100ft Rd (Ember & Oak)"),
        ("indiranagar_12th", 12.9719, 77.6412, "12th Main Indiranagar (Maya Drop-off)"),
        ("halasuru_metro", 12.9765, 77.6305, "Halasuru Metro"),
        ("ulsoor_lake", 12.9817, 77.6215, "Ulsoor Lake Rd (Forno Vivo)"),
        ("mg_road", 12.9756, 77.6066, "MG Road / Church St"),
        ("richmond_circle", 12.9665, 77.5960, "Richmond Circle"),
        ("domlur_flyover", 12.9610, 77.6387, "Domlur Flyover"),
        ("ejipura_signal", 12.9445, 77.6295, "Ejipura Signal"),
        ("koramangala_4th", 12.9352, 77.6245, "Koramangala 4th Block (Saffron Hearth)"),
        ("koramangala_nexus", 12.9345, 77.6112, "Koramangala 7th Block"),
        ("st_johns_road", 12.9515, 77.6105, "Austin Town / Richmond Rd"),
        ("silk_board", 12.9177, 77.6238, "Silk Board Junction"),
        ("hsr_sector1", 12.9121, 77.6446, "HSR Layout Sector 1 (Kuro Broth)"),
        ("agaram_orr", 12.9285, 77.6430, "Agara / Outer Ring Rd"),
    ]
    for nid, lat, lng, label in intersections:
        graph.add_node(nid, lat, lng, label)

    roads = [
        ("indiranagar_100ft", "indiranagar_12th", 24.0),
        ("indiranagar_100ft", "halasuru_metro", 26.0),
        ("indiranagar_12th", "domlur_flyover", 25.0),
        ("halasuru_metro", "ulsoor_lake", 24.0),
        ("halasuru_metro", "domlur_flyover", 26.0),
        ("ulsoor_lake", "mg_road", 25.0),
        ("mg_road", "richmond_circle", 24.0),
        ("mg_road", "st_johns_road", 25.0),
        ("richmond_circle", "st_johns_road", 26.0),
        ("st_johns_road", "koramangala_nexus", 26.0),
        ("st_johns_road", "ejipura_signal", 24.0),
        ("domlur_flyover", "ejipura_signal", 28.0),
        ("domlur_flyover", "agaram_orr", 32.0),
        ("ejipura_signal", "koramangala_4th", 24.0),
        ("koramangala_4th", "koramangala_nexus", 22.0),
        ("koramangala_4th", "silk_board", 26.0),
        ("koramangala_4th", "agaram_orr", 28.0),
        ("koramangala_nexus", "silk_board", 24.0),
        ("silk_board", "hsr_sector1", 26.0),
        ("hsr_sector1", "agaram_orr", 28.0),
    ]
    for u, v, speed in roads:
        graph.add_road(u, v, speed_kmh=speed, bidirectional=True)

    return graph
