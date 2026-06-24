"""Domain value object — third file in domain folder to keep it above threshold."""


class Money:
    """Simple money value object."""

    def __init__(self, amount: float, currency: str = "USD") -> None:
        self.amount = amount
        self.currency = currency

    def add(self, other: "Money") -> "Money":
        return Money(self.amount + other.amount, self.currency)
