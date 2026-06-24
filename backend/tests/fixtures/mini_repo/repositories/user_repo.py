"""User repository — no RAG/API keywords; should land in 'repositories' district."""


class UserRepository:
    def __init__(self, conn):
        self._conn = conn

    def find_by_id(self, user_id: int) -> dict:
        return self._conn.execute("SELECT * FROM users WHERE id = ?", (user_id,))

    def save(self, user: dict) -> None:
        self._conn.execute(
            "INSERT INTO users (name, email) VALUES (?, ?)",
            (user["name"], user["email"]),
        )
