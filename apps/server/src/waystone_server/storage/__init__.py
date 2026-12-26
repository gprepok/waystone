"""File-based storage for Waystone libraries. See docs/PLANNING.md §6."""

from .documents import ANY_REV, DocumentInfo, DocumentStore, StoredDocument
from .errors import StorageError
from .events import EventLog
from .library import LIBRARY_FILE, Library, create_library, open_library
from .watcher import ChangeHub, watch_library

__all__ = [
    "ANY_REV",
    "LIBRARY_FILE",
    "ChangeHub",
    "DocumentInfo",
    "DocumentStore",
    "EventLog",
    "Library",
    "StorageError",
    "StoredDocument",
    "create_library",
    "open_library",
    "watch_library",
]
