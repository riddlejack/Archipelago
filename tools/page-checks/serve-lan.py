# A review build served to the local network, for Jack's other laptop (November 5, 2026; Jack: "I do have a spare
# Windows laptop. It's old"). serve-review.py's server (byte ranges for the films, hashed /_astro/ files cached for
# good, everything else revalidated), on every interface instead of 127.0.0.1, and one more address: /__diag?<json>,
# which the islands page's ?stats=1&diag=post readings are sent to every 2 s (page/diag.ts); each is written as a line
# of JSON (the time, the laptop's address and browser, the readings) to the readings file, so the laptop's numbers
# reach this Mac without copying anything.
#
#   /usr/bin/python3 tools/page-checks/serve-lan.py <port> <dist> <readings.jsonl>
#
# /usr/bin/python3 because macOS's firewall already lets it take connections (no prompt on Jack's screen).
# WebGPU needs a secure context: from another machine this http address is one only where that browser is told so
# (chrome://flags/#unsafely-treat-insecure-origin-as-secure); without it the islands draw on WebGL2.
import functools, http.server, json, os, re, socket, sys, time, urllib.parse


class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # keep-alive: the islands fetch hundreds of files

    def end_headers(self):
        if self.path.startswith('/_astro/'):
            self.send_header('Cache-Control', 'public, max-age=31536000, immutable')
        else:
            self.send_header('Cache-Control', 'no-cache')
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    def do_GET(self):
        if self.path.startswith('/__diag'):
            q = urllib.parse.urlsplit(self.path).query
            try:
                readings = json.loads(urllib.parse.unquote(q))
            except ValueError:
                readings = q[:4000]
            line = {'t': time.strftime('%Y-%m-%dT%H:%M:%S'), 'from': self.client_address[0], 'ua': self.headers.get('User-Agent', ''), 'readings': readings}
            with open(READINGS, 'a') as f:
                f.write(json.dumps(line) + '\n')
            self.send_response(204)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        return super().do_GET()

    def send_head(self):
        m = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '').strip())
        path = self.translate_path(self.path)
        if not m or os.path.isdir(path) or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        a, b = m.groups()
        if a == '':
            start, end = max(0, size - int(b or 0)), size - 1
        else:
            start, end = int(a), min(int(b) if b else size - 1, size - 1)
        if start >= size or start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        f = open(path, 'rb')
        f.seek(start)
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Last-Modified', self.date_time_string(os.path.getmtime(path)))
        self.end_headers()
        self._left = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        left = getattr(self, '_left', None)
        if left is None:
            return super().copyfile(source, outputfile)
        self._left = None
        while left > 0:
            chunk = source.read(min(1 << 20, left))
            if not chunk:
                break
            outputfile.write(chunk)
            left -= len(chunk)

    def log_message(self, *a):
        pass


H.extensions_map.update({'.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm', '.ktx2': 'image/ktx2'})
port, root, READINGS = int(sys.argv[1]), sys.argv[2], sys.argv[3]
# the address the laptop reaches this Mac at: the interface a packet to the internet would leave by
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
try:
    s.connect(('192.0.2.1', 9))  # (no packet is sent: a UDP connect only picks the route)
    ip = s.getsockname()[0]
except OSError:
    ip = '?'
finally:
    s.close()
print(f'serving {root} at http://{ip}:{port}/ (readings to {READINGS})', flush=True)
http.server.ThreadingHTTPServer(('0.0.0.0', port), functools.partial(H, directory=root)).serve_forever()
