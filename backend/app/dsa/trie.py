"""
Trie (Prefix Tree) for instant search autocomplete in plain Python.

WHY A TRIE?
When a hungry user types "sm" or "ram", scanning every restaurant and menu item
in a loop slows down as the catalog grows. A Trie organizes words character-by-character
so lookup time depends ONLY on the length of the typed prefix (typically 2-8 letters),
not on how many thousands of dishes exist!

COMPLEXITY
- insert(phrase):       O(L) where L is total characters across indexed tokens.
- autocomplete(prefix): O(P + K log K) where P is prefix length and K is matching entries.
- Space:                O(Total unique characters across indexed words).
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class SearchEntry:
    """A searchable restaurant, dish, or cuisine stored in the Trie."""

    item_id: str
    kind: str          # "restaurant", "dish", or "cuisine"
    title: str
    subtitle: str      # e.g., restaurant name or cuisine category
    slug: str          # restaurant slug or cuisine filter target
    score: float = 0.0 # higher score ranks first (e.g. rating or popularity)
    cuisine: str = ""
    image_url: str = ""
    price: float | None = None


class TrieNode:
    """Single node in the prefix tree."""

    __slots__ = ("children", "entries")

    def __init__(self) -> None:
        self.children: dict[str, "TrieNode"] = {}
        self.entries: dict[str, SearchEntry] = {}  # item_id -> SearchEntry (deduplicated)


class SearchTrie:
    """Case-insensitive prefix tree indexing full titles and individual words."""

    def __init__(self) -> None:
        self.root = TrieNode()

    def _insert_token(self, token: str, entry: SearchEntry) -> None:
        node = self.root
        for ch in token:
            if ch not in node.children:
                node.children[ch] = TrieNode()
            node = node.children[ch]
        node.entries[entry.item_id] = entry

    def insert(self, entry: SearchEntry) -> None:
        """Index full title, individual words, and optional cuisine words."""
        clean = entry.title.strip().lower()
        if not clean:
            return
        self._insert_token(clean, entry)
        for source in (clean, entry.cuisine.strip().lower()):
            for word in source.split():
                alpha_word = word.strip(",.&()-")
                if alpha_word and alpha_word != clean:
                    self._insert_token(alpha_word, entry)

    def _collect_subtree(self, node: TrieNode, results: dict[str, SearchEntry]) -> None:
        for item_id, entry in node.entries.items():
            results[item_id] = entry
        for child in node.children.values():
            self._collect_subtree(child, results)

    def autocomplete(self, prefix: str, limit: int = 8) -> list[SearchEntry]:
        """Return up to `limit` unique entries matching `prefix`, ranked by score."""
        clean_prefix = prefix.strip().lower()
        if not clean_prefix or limit <= 0:
            return []

        node = self.root
        for ch in clean_prefix:
            if ch not in node.children:
                return []
            node = node.children[ch]

        matched: dict[str, SearchEntry] = {}
        self._collect_subtree(node, matched)

        ranked = sorted(
            matched.values(),
            key=lambda e: (
                0 if e.title.lower().startswith(clean_prefix) else 1,
                -e.score,
                e.title.lower(),
            ),
        )
        return ranked[:limit]

    def autocomplete_grouped(self, prefix: str, limit_per_kind: int = 5) -> dict[str, list[SearchEntry]]:
        """Return grouped matches separated into restaurants, dishes, and cuisines."""
        matches = self.autocomplete(prefix, limit=limit_per_kind * 4)
        grouped: dict[str, list[SearchEntry]] = {"restaurants": [], "dishes": [], "cuisines": []}
        for item in matches:
            bucket = (
                "restaurants"
                if item.kind == "restaurant"
                else "dishes"
                if item.kind == "dish"
                else "cuisines"
            )
            if len(grouped[bucket]) < limit_per_kind:
                grouped[bucket].append(item)
        return grouped

    def rebuild(self, entries: list[SearchEntry]) -> None:
        """Clear and rebuild the entire Trie cleanly."""
        self.root = TrieNode()
        for entry in entries:
            self.insert(entry)
