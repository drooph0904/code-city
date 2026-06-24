"""Product model — second file in model/ folder."""


class Product:
    """Simple product model."""

    def __init__(self, product_id: int, name: str, price: float) -> None:
        self.product_id = product_id
        self.name = name
        self.price = price

    def discount(self, pct: float) -> float:
        return self.price * (1 - pct / 100)
