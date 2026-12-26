class StorageError(Exception):
    """Base class for storage errors; `code` is a stable identifier sent to the UI."""

    code = "storage_error"
    status = 500


class InvalidPath(StorageError):
    code = "invalid_path"
    status = 400

    def __init__(self, path: str) -> None:
        super().__init__(f"Invalid library path: {path!r}")


class NotFound(StorageError):
    code = "not_found"
    status = 404


class RevisionConflict(StorageError):
    """The document changed on disk since the client loaded it (or exists when creating)."""

    code = "revision_conflict"
    status = 412

    def __init__(self, path: str, current_rev: str | None) -> None:
        super().__init__(f"{path} has changed on disk")
        self.current_rev = current_rev


class InvalidDocument(StorageError):
    code = "invalid_document"
    status = 422

    def __init__(self, message: str, issues: list[dict[str, str]] | None = None) -> None:
        super().__init__(message)
        self.issues = issues or []


class NewerSchema(StorageError):
    """Refuse to overwrite a document written by a newer Waystone version (would lose data)."""

    code = "newer_schema"
    status = 409


class LibraryReadOnly(StorageError):
    """The whole library is read-only (written by a newer app, or awaiting a safe upgrade)."""

    code = "library_read_only"
    status = 409

    def __init__(self, reason: str) -> None:
        super().__init__(f"The library is read-only ({reason})")
        self.reason = reason


class NoLibraryOpen(StorageError):
    code = "no_library_open"
    status = 409

    def __init__(self) -> None:
        super().__init__("No library is open")


class InvalidLibrary(StorageError):
    code = "invalid_library"
    status = 400
