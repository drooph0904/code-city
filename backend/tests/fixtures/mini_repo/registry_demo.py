from worker import process            # worker.py already exists in the fixture (has process())

_HANDLERS = {"a": process}


def dispatch(kind):
    return _HANDLERS[kind]()           # registry dispatch
