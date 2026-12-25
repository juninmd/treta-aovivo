"""HTTP behaviour of the local server, with a fake model: no GPU, no packages to install.

  python3 -m unittest discover -s tools/whisper-server
"""

import http.client
import json
import socket
import sys
import threading
import types
import unittest
from http.server import ThreadingHTTPServer

# server.py imports these at the top; no test here decodes audio or runs a model.
for name in ("numpy", "faster_whisper"):
    sys.modules.setdefault(name, types.ModuleType(name))
if not hasattr(sys.modules["faster_whisper"], "WhisperModel"):
    sys.modules["faster_whisper"].WhisperModel = object

import server  # noqa: E402

BOUNDARY = "x-test"
FORM = f"multipart/form-data; boundary={BOUNDARY}"


def form(**fields: str) -> bytes:
    parts = [f'--{BOUNDARY}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in fields.items()]
    return ("".join(parts) + f"--{BOUNDARY}--\r\n").encode()


class FakeTranscriber:
    name = "fake"

    def transcribe(self, audio, language, prompt, temperature):
        if audio == b"boom":
            raise RuntimeError("out of memory")
        return {"text": f"{audio.decode()} t={temperature}"}


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), None)
        self.port = self.httpd.server_address[1]
        self.httpd.RequestHandlerClass = server.make_handler(FakeTranscriber(), self.port)
        self.httpd.daemon_threads = True
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def request(self, method, path, body=None, ctype=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(conn.close)
        conn.request(method, path, body, {"Content-Type": ctype} if ctype else {})
        res = conn.getresponse()
        return res.status, json.loads(res.read())

    def post(self, body, ctype=FORM):
        return self.request("POST", "/v1/audio/transcriptions", body, ctype)

    def test_transcribes_a_well_formed_request(self):
        self.assertEqual(self.post(form(file="oi", temperature="0.2")), (200, {"text": "oi t=0.2"}))
        self.assertEqual(self.post(form(file="oi")), (200, {"text": "oi t=0.0"}))

    def test_a_body_that_is_not_multipart_is_a_client_error(self):
        for ctype in ("multipart/form-data", FORM):
            status, body = self.post(b"lixo", ctype)
            self.assertEqual((status, body["error"]["message"]), (400, "invalid multipart body"))

    def test_a_bad_temperature_is_a_client_error(self):
        for value in ("abc", "nan", "-1", "1.5"):
            status, body = self.post(form(file="oi", temperature=value))
            self.assertEqual(status, 400, value)
            self.assertIn("between 0 and 1", body["error"]["message"])

    def test_a_model_failure_is_still_a_server_error(self):
        status, body = self.post(form(file="boom"))
        self.assertEqual((status, body["error"]["message"]), (500, "transcription failed: out of memory"))

    def test_a_query_string_does_not_change_the_route(self):
        self.assertEqual(self.request("GET", "/health?x=1"), (200, {"ok": True, "model": "fake"}))
        self.assertEqual(self.request("GET", "/v1/models?x=1")[0], 200)
        self.assertEqual(self.request("GET", "/other?x=/health")[0], 404)

    def test_a_stalled_body_is_dropped_while_others_are_served(self):
        self.httpd.RequestHandlerClass.timeout = 0.5
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as stalled:
            head = f"POST /v1/audio/transcriptions HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nContent-Type: {FORM}\r\nContent-Length: 1000000\r\n\r\n"
            stalled.sendall(head.encode() + b"0123456789")
            self.assertEqual(self.request("GET", "/health")[0], 200)
            self.assertIn(b"408", stalled.recv(4096))

    def test_the_real_timeout_is_set(self):
        self.assertEqual(server.make_handler(FakeTranscriber(), 1).timeout, server.SOCKET_TIMEOUT)


if __name__ == "__main__":
    unittest.main()
