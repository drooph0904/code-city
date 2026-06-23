from worker import process


class BG:
    def add_task(self, fn, *a): ...


def handle(bg):
    bg.add_task(process, 5)   # deferred call to process
