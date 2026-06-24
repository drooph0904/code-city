"""Order model — third file in model/ folder, keeps it above the fold threshold."""
from .product import Product


class Order:
    """Simple order model."""

    def __init__(self, order_id: int) -> None:
        self.order_id = order_id
        self.items: list[Product] = []

    def total(self) -> float:
        return sum(p.price for p in self.items)
