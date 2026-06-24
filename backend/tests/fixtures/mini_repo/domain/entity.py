"""Domain entity — part of the domain folder, display-name 'Models'."""
from .base_model import BaseEntity


class UserEntity(BaseEntity):
    """User domain entity."""

    name: str = ""

    def greet(self) -> str:
        return f"Hello, {self.name}"
