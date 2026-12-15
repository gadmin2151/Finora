"""Log operational events without recording private request URLs."""

import logging


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO)
    # HTTPX includes full receipt links in its default request log. Finora's
    # own HTTP middleware records request IDs and status without paths.
    for name in ("httpx", "httpcore", "uvicorn.access"):
        logging.getLogger(name).setLevel(logging.WARNING)
