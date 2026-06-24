"""Tag repository — third file in repositories/ to exceed the fold threshold."""
from typing import List


class TagRepository:
    """Minimal tag repository for testing."""

    def __init__(self) -> None:
        self._tags: dict[str, int] = {}

    def all_tags(self) -> List[str]:
        return list(self._tags.keys())

    def add_tag(self, tag: str) -> None:
        self._tags[tag] = self._tags.get(tag, 0) + 1
