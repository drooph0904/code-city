from models import Widget
from db import connect


def build_widget() -> Widget:
    """Create and build a widget. Typed-method calls for Jedi cross-file resolution."""
    w = Widget()
    w.build()      # Jedi resolves: models.py::Widget.build (cross-file, type-inferred)
    w.render()     # Jedi resolves: models.py::Widget.render (cross-file, type-inferred)
    connect()      # Jedi resolves: db.py::connect (cross-file import, not same-file name)
    return w
