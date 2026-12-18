"""iPad で試すためのローカルサーバー。

    .venv/bin/python touch-kare/tools/serve.py

Mac と iPad を同じ Wi-Fi につないで、表示された http://192.168.… のアドレスを
iPad の Safari で開く。止めるときは Control + C。

※ この開き方(http)では「オフライン保存」は働かない(iPad 側の決まり)。
   動き・見た目・セリフのタイミングの確認用。オフラインの確認は https で置いた本番の場所で行う。
"""
import argparse
import http.server
import os
import re
import socket
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    """毎回最新のファイルを返す + 動画の部分読み込み(Range)に対応"""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".mp4": "video/mp4",
        ".js": "text/javascript",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        rng = self.headers.get("Range")
        path = self.translate_path(self.path)
        m = re.match(r"bytes=(\d*)-(\d*)$", rng or "")
        if not m or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        start = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2)))
        end = int(m.group(2)) if m.group(1) and m.group(2) else size - 1
        end = min(end, size - 1)
        if start > end:
            self.send_error(416)
            return None
        f = open(path, "rb")
        f.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        self._remaining = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        remaining = getattr(self, "_remaining", None)
        if remaining is None:
            return super().copyfile(source, outputfile)
        while remaining > 0:
            chunk = source.read(min(65536, remaining))
            if not chunk:
                break
            outputfile.write(chunk)
            remaining -= len(chunk)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    handler = partial(Handler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(("0.0.0.0", args.port), handler)
    ip = lan_ip()
    print("iPad の Safari でこのアドレスを開いてね:")
    print(f"  http://{ip}:{args.port}/")
    print(f"  http://{ip}:{args.port}/?debug   ← 確認用の表示つき")
    print(f"  http://{ip}:{args.port}/?debug&soak=8   ← 8秒ごとに自動で反応(長時間テスト)")
    print("止めるときは Control + C")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
