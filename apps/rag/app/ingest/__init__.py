"""Ingestion: download → extract → clean → chunk → embed → write."""


class IngestError(Exception):
    """An error with a message the teacher can read."""

    retryable = False

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class PermanentError(IngestError):
    """Retrying won't help (unsupported file, unreadable pages, password...)."""


class RetryableError(IngestError):
    """Might work next time (network, Supabase hiccup)."""

    retryable = True
