"""Domain base model — maps to 'Models' district (same display name as models.py)."""


class BaseEntity:
    """Minimal base entity for domain objects."""

    id: int = 0

    def validate(self) -> bool:
        return self.id >= 0
