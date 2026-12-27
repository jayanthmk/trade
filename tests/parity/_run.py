"""Run one repo script with a frozen clock and no network (parity harness helper).
Usage: python _run.py <script.py> [args...]   (env PARITY_NOW = ISO instant with offset)"""
import datetime as _dt, os, runpy, socket, sys, time

for _m in ("numpy", "pandas"):   # import C-backed libraries BEFORE patching datetime (they capture the real types)
    try:
        __import__(_m)
    except ImportError:
        pass

NOW = _dt.datetime.fromisoformat(os.environ["PARITY_NOW"])


class _DT(_dt.datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW.astimezone(tz) if tz else NOW.replace(tzinfo=None)

    @classmethod
    def today(cls):
        return NOW.replace(tzinfo=None)

    @classmethod
    def utcnow(cls):
        return NOW.astimezone(_dt.timezone.utc).replace(tzinfo=None)


class _D(_dt.date):
    @classmethod
    def today(cls):
        return NOW.date()


_dt.datetime = _DT
_dt.date = _D
time.time = lambda: NOW.timestamp()


def _no_net(*a, **k):
    raise OSError("network disabled in parity harness")


socket.socket.connect = _no_net
socket.create_connection = _no_net
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "stub"))   # offline yfinance
script = sys.argv[1]
sys.argv = [script] + sys.argv[2:]
sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
runpy.run_path(script, run_name="__main__")
