"""User model — in model/ folder which also maps to 'Models' display name."""


class User:
    """Simple user model for testing district name-merge."""

    def __init__(self, user_id: int, username: str) -> None:
        self.user_id = user_id
        self.username = username

    def display(self) -> str:
        return f"User({self.user_id}, {self.username!r})"
