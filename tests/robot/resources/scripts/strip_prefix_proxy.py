"""A minimal reverse proxy that strips a path prefix, like Apache's 'ProxyPass /dashboards/ http://dashboard:8543/'.

Used by the server tests to show that the dashboard, the admin page and the API docs work behind such a proxy
without --basepath: the server never sees the prefix, so every link it serves has to be relative.

Usage: python strip_prefix_proxy.py <listen port> <server port> <prefix>
"""

import sys
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LISTEN_PORT, SERVER_PORT, PREFIX = int(sys.argv[1]), int(sys.argv[2]), "/" + sys.argv[3].strip("/")
# hop-by-hop headers belong to one connection and are not forwarded
HOP_BY_HOP = {"connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "proxy-authorization"}


class StripPrefixHandler(BaseHTTPRequestHandler):
    def _forward(self):
        if not self.path.startswith(PREFIX + "/"):
            self.send_error(404, f"Only {PREFIX}/ is proxied")
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {key: value for key, value in self.headers.items() if key.lower() not in HOP_BY_HOP | {"host"}}
        connection = HTTPConnection("127.0.0.1", SERVER_PORT, timeout=120)
        connection.request(self.command, self.path[len(PREFIX):], body=body, headers=headers)
        response = connection.getresponse()
        content = response.read()
        self.send_response(response.status, response.reason)
        for key, value in response.getheaders():
            if key.lower() not in HOP_BY_HOP | {"content-length"}:
                self.send_header(key, value)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)
        connection.close()

    do_GET = do_POST = do_DELETE = do_PUT = do_HEAD = _forward

    def log_message(self, format, *args):
        sys.stdout.write("proxy: " + format % args + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", LISTEN_PORT), StripPrefixHandler).serve_forever()
