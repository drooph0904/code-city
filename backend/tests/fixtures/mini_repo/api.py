from db import connect, query


def get_users():
    """Return all users."""
    connect()
    return query("SELECT * FROM users")
