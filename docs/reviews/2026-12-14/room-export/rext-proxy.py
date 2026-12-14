#!/usr/bin/env python3
"""Buffering proxy: browser-friendly keep-alive front for php -S (which
answers every request with Connection: close, making connection-pooling
clients reuse dead sockets and surface 502s).

Front (127.0.0.1:8001): HTTP/1.1, Content-Length, keep-alive.
Back  (127.0.0.1:8000): fresh connection per request, Connection: close.
"""
import http.client
import http.server
import re
import socketserver
import urllib.request

BACKEND_HOST, BACKEND_PORT = "127.0.0.1", 8000
HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection"}
ASSET = re.compile(
    r"^(?:/(?:css|js|fonts|build|images|vendor|livewire)/"
    r"|.*\.(?:css|js|mjs|map|png|jpe?g|svg|woff2?|ttf|ico|webp)(?:\?|$))"
)
CACHE: dict = {}  # path -> ([(name, value)], body) for asset GETs


class Proxy(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _run(self, method, tag):
        if self.path.startswith("/__probe") or self.path.startswith("/__big"):
            big = self.path.startswith("/__big")
            payload = (b"<!doctype html><html><head><title>big</title></head><body>BIG OK "
                       + (b"x" * (44000 if big else 0)) + b"</body></html>")
            self._logreq(tag, 200)
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if self.path.startswith("/__huge"):
            payload = (b"<!doctype html><html><head><title>huge</title></head><body>HUGE OK "
                       + (b"x" * 400000) + b"</body></html>")
            self._logreq(tag, 200)
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if self.path.startswith("/__hdr"):
            payload = (b"<!doctype html><html><head><title>hdr</title></head><body>HDR OK</body></html>")
            self._logreq(tag, 200)
            self.send_response(200)
            self.send_header("Host", "127.0.0.1:8001")
            self.send_header("X-Powered-By", "PHP/8.4.28")
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Expires", "Tue, 14 Dec 2027 05:28:28 GMT")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Last-Modified", "Mon, 31 Aug 2026 15:40:46 GMT")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None

        # Assets never change during a demo run and the desktop browser layer
        # 502s them when its pooled connections queue behind slow requests —
        # serve them from memory after the first pass.
        if method == "GET" and ASSET.match(self.path) and self.path in CACHE:
            hdrs, data = CACHE[self.path]
            self._logreq(tag, 200)
            self.send_response(200)
            for k, v in hdrs:
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        conn = http.client.HTTPConnection(BACKEND_HOST, BACKEND_PORT, timeout=30)
        headers = {
            k: v for k, v in self.headers.items() if k.lower() not in HOP
        }
        headers["Connection"] = "close"
        # keep the original Host: Laravel builds asset URLs from it, and the
        # browser must keep fetching them through THIS proxy (php -S answers
        # Connection: close and the desktop proxy reuses dead sockets -> 502).
        try:
            conn.request(method, self.path, body=body, headers=headers)
            resp = conn.getresponse()
            data = resp.read()
            self._logreq(tag, resp.status)
            if resp.status == 200 and method == "GET" and ASSET.match(self.path):
                CACHE[self.path] = (
                    [(k, v) for k, v in resp.getheaders()
                     if k.lower() not in HOP | {"content-length", "date", "cache-control"}],
                    data,
                )
            self.send_response(resp.status)
            seen_cl = False
            for k, v in resp.getheaders():
                lk = k.lower()
                if lk in HOP:
                    continue
                if lk == "set-cookie":
                    self.send_header("Set-Cookie", v)  # allow multiples
                    continue
                if lk == "content-length":
                    seen_cl = True  # ours is authoritative; skip upstream's
                    continue
                if lk == "date":
                    continue  # send_response() adds one
                if lk == "cache-control":
                    continue  # ours below is authoritative (no-store)
                self.send_header(k, v)
            self.send_header("Cache-Control", "no-store")  # never negatively cache
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if method != "HEAD":
                self.wfile.write(data)
        except (ConnectionError, OSError) as exc:
            self._logreq(tag, f"PROXY-ERR {exc}")
            payload = f"proxy error: {exc}".encode()
            self.send_response(502)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        finally:
            conn.close()

    def do_GET(self):
        self._run("GET")

    def do_POST(self):
        self._run("POST")

    def do_GET(self):
        self._run("GET", "GET")

    def do_POST(self):
        self._run("POST", "POST")

    def do_PUT(self):
        self._run("PUT", "PUT")

    def do_PATCH(self):
        self._run("PATCH", "PATCH")

    def do_DELETE(self):
        self._run("DELETE", "DELETE")

    def do_HEAD(self):
        self._run("HEAD", "HEAD")

    def log_message(self, fmt, *args):
        pass  # quiet

    def _logreq(self, method, status=None):
        import datetime
        with open("/tmp/opencode/rext-proxy.log", "a") as fh:
            fh.write(f"== {datetime.datetime.now().strftime('%H:%M:%S.%f')[:-3]} {method} {self.path} -> {status} port={self.client_address[1]} conn={self.headers.get('Connection')} proto={self.request_version}\n")


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    Server(("127.0.0.1", 8001), Proxy).serve_forever()