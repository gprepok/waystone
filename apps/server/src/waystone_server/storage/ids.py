"""ULID generation: 26-char, time-sortable, URL- and filename-safe identifiers."""

import os
import threading
import time

_CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_RANDOM_BITS = 80


def _now_ms() -> int:
    return int(time.time() * 1000)


def _random() -> int:
    return int.from_bytes(os.urandom(_RANDOM_BITS // 8), "big")


def _encode(timestamp_ms: int, randomness: int) -> str:
    value = (timestamp_ms << _RANDOM_BITS) | randomness
    chars = []
    for _ in range(26):
        chars.append(_CROCKFORD[value & 0x1F])
        value >>= 5
    return "".join(reversed(chars))


def new_ulid(timestamp_ms: int | None = None) -> str:
    return _encode(_now_ms() if timestamp_ms is None else timestamp_ms, _random())


class MonotonicUlids:
    """ULIDs that strictly increase, even within one millisecond or if the clock steps back.

    Needed where ids define order (the event log); plain ULIDs in the same ms sort randomly.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._last_ts = -1
        self._last_rand = 0

    def __call__(self, timestamp_ms: int | None = None) -> str:
        ts = _now_ms() if timestamp_ms is None else timestamp_ms
        with self._lock:
            if ts > self._last_ts:
                rand = _random()
            else:
                ts, rand = self._last_ts, self._last_rand + 1
                if rand >= 1 << _RANDOM_BITS:
                    ts, rand = ts + 1, _random()
            self._last_ts, self._last_rand = ts, rand
        return _encode(ts, rand)
