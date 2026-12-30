"""Serve the game at http://localhost:5749. Files are never cached, so an edit shows on reload."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    # Windows can map these wrongly in the registry, and browsers then refuse to run them.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


ThreadingHTTPServer(("127.0.0.1", 5749), partial(Handler, directory=Path(__file__).parent)).serve_forever()
