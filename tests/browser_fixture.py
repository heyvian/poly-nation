"""Serve the static app so browser checks exercise the same asset URLs as Pages."""
# Serving the published paths exercises the same district and drawing assets a local studio session uses.

from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class EmptyDesignHandler(QuietHandler):
    """Give solver regressions their neutral, unplaced starting project."""

    def do_GET(self):
        if urlsplit(self.path).path not in ('/', '/index.html'):
            return super().do_GET()
        index = (Path(self.directory) / 'index.html').read_bytes()
        seed = b"""<script>(() => {
          const key = 'poly-nation-massing-lab-v2.5';
          if (!localStorage.getItem(key))
            localStorage.setItem(key, JSON.stringify({ schemaVersion: 18, state: {} }));
        })();</script>"""
        page = index.replace(b'</head>', seed + b'</head>', 1)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(page)))
        self.end_headers()
        self.wfile.write(page)


@contextmanager
def serve_lab(root, *, published_defaults=False):
    handler = partial(QuietHandler if published_defaults else EmptyDesignHandler, directory=root)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            worker.join()
