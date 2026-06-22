def connect():
    """Open the database connection."""
    return {"conn": True}


def query(sql):
    return [sql]
