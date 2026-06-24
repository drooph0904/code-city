"""Article repository — second file in repositories/ to keep district above threshold."""
from typing import Optional


class ArticleRepository:
    """Minimal article repository for testing."""

    def __init__(self) -> None:
        self._articles: dict[int, dict] = {}

    def find_by_id(self, article_id: int) -> Optional[dict]:
        return self._articles.get(article_id)

    def save(self, article: dict) -> None:
        self._articles[article["id"]] = article
