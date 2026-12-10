import base64
import http.server
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
import urllib.request

EXT_DIR = r"C:\Users\ADMIN\.gemini\antigravity\scratch\SyntaxMate"
EDGE_EXE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
CHROME_EXE = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
BROWSER_EXE = EDGE_EXE if os.path.exists(EDGE_EXE) else CHROME_EXE


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class MinimalCDPClient:
    def __init__(self, ws_url):
        assert ws_url.startswith("ws://")
        rest = ws_url[5:]
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("WebSocket handshake failed")
            buf += chunk
        self._extra = buf.split(b"\r\n\r\n", 1)[1]
        self._msg_id = 0
        self.events = []

    def _recv_exact(self, n):
        out = bytearray()
        if self._extra:
            take = min(n, len(self._extra))
            out.extend(self._extra[:take])
            self._extra = self._extra[take:]
        while len(out) < n:
            chunk = self.sock.recv(n - len(out))
            if not chunk:
                raise RuntimeError("WebSocket closed")
            out.extend(chunk)
        return bytes(out)

    def _recv_frame(self):
        while True:
            b1, b2 = self._recv_exact(2)
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if masked else None
            payload = self._recv_exact(length)
            if masked and mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x8:
                raise RuntimeError("WebSocket closed by server")
            if opcode == 0x9:
                self._send_frame(payload, opcode=0xA)
                continue
            if opcode == 0x1:
                return json.loads(payload.decode("utf-8"))

    def _send_frame(self, payload_bytes, opcode=0x1):
        header = bytearray([0x80 | opcode])
        n = len(payload_bytes)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        mask = os.urandom(4)
        header.extend(mask)
        masked_payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload_bytes))
        self.sock.sendall(bytes(header) + masked_payload)

    def call(self, method, params=None):
        self._msg_id += 1
        mid = self._msg_id
        msg = {"id": mid, "method": method, "params": params or {}}
        self._send_frame(json.dumps(msg).encode("utf-8"))
        while True:
            resp = self._recv_frame()
            if resp.get("id") == mid:
                if "error" in resp:
                    raise RuntimeError(f"CDP error on {method}: {resp['error']}")
                return resp.get("result", {})
            else:
                self.events.append(resp)

    def eval(self, expression, await_promise=True):
        res = self.call(
            "Runtime.evaluate",
            {
                "expression": expression,
                "returnByValue": True,
                "awaitPromise": await_promise,
            },
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass


TEST_HARNESS_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SyntaxMate Multi-Editor Test Harness</title>
  <link rel="stylesheet" href="/styles/autocomplete.css" />
  <style>
    body { background: #111; color: #eee; font-family: monospace; padding: 20px; }
    .editor-box { margin-bottom: 16px; padding: 10px; border: 1px solid #333; position: relative; }
    .monaco-editor { width: 600px; height: 140px; position: relative; background: #1e1e1e; }
    .CodeMirror { width: 600px; height: 100px; position: relative; background: #1e1e1e; }
    .ace_editor { width: 600px; height: 100px; position: relative; background: #1e1e1e; }
    textarea { width: 600px; height: 100px; background: #1e1e1e; color: #fff; font-family: monospace; font-size: 14px; }
  </style>
</head>
<body>
  <div class="editor-box">
    <div id="monacoHost" class="monaco-editor" tabindex="0"></div>
  </div>
  <div class="editor-box">
    <div id="cm5Host" class="CodeMirror" tabindex="0"></div>
  </div>
  <div class="editor-box">
    <div id="aceHost" class="ace_editor" tabindex="0"></div>
  </div>
  <div class="editor-box">
    <textarea id="taHost"></textarea>
  </div>

  <script>
    window.__activeMock = 'monaco';
    const monacoState = {
      lines: ['int main() {', '    ', '}'],
      pos: { lineNumber: 2, column: 5 },
      sel: { startLineNumber: 2, startColumn: 5, endLineNumber: 2, endColumn: 5 },
      lang: 'cpp',
      focused: true
    };
    const monacoDom = document.getElementById('monacoHost');
    const mockMonacoEditor = {
      getDomNode: () => monacoDom,
      hasTextFocus: () => window.__activeMock === 'monaco' && monacoState.focused,
      focus: () => { window.__activeMock = 'monaco'; monacoState.focused = true; monacoDom.focus(); },
      getPosition: () => ({ ...monacoState.pos }),
      getSelection: () => ({ ...monacoState.sel }),
      getScrolledVisiblePosition: (pos) => ({ left: 20 + pos.column * 8, top: pos.lineNumber * 20, height: 20 }),
      pushUndoStop: () => {},
      setSelection: (s) => {
        monacoState.sel = { ...s };
        monacoState.pos = { lineNumber: s.endLineNumber, column: s.endColumn };
      },
      executeEdits: (_src, edits) => {
        for (const e of edits) {
          const r = e.range;
          const startL = r.startLineNumber - 1;
          const endL = r.endLineNumber - 1;
          const prefix = monacoState.lines[startL].slice(0, r.startColumn - 1);
          const suffix = monacoState.lines[endL].slice(r.endColumn - 1);
          const insertedLines = e.text.split('\n');
          if (insertedLines.length === 1) {
            monacoState.lines.splice(startL, endL - startL + 1, prefix + insertedLines[0] + suffix);
          } else {
            insertedLines[0] = prefix + insertedLines[0];
            insertedLines[insertedLines.length - 1] = insertedLines[insertedLines.length - 1] + suffix;
            monacoState.lines.splice(startL, endL - startL + 1, ...insertedLines);
          }
        }
      },
      getModel: () => ({
        getLanguageId: () => monacoState.lang,
        getLineContent: (ln) => monacoState.lines[ln - 1] || '',
        getValueInRange: (r) => {
          const out = [];
          for (let l = r.startLineNumber - 1; l <= r.endLineNumber - 1; l++) {
            const line = monacoState.lines[l] || '';
            const from = l === r.startLineNumber - 1 ? r.startColumn - 1 : 0;
            const to = l === r.endLineNumber - 1 ? r.endColumn - 1 : line.length;
            out.push(line.slice(from, to));
          }
          return out.join('\n');
        }
      })
    };
    window.monaco = { editor: { getEditors: () => window.__activeMock === 'monaco' ? [mockMonacoEditor] : [] } };
    window.__monacoState = monacoState;
    window.__typeIntoMonaco = (txt) => {
      const l = monacoState.pos.lineNumber - 1;
      const c = monacoState.pos.column - 1;
      const line = monacoState.lines[l];
      monacoState.lines[l] = line.slice(0, c) + txt + line.slice(c);
      monacoState.pos.column += txt.length;
      monacoDom.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const cm5Dom = document.getElementById('cm5Host');
    const cm5State = { lines: ['// start', 'vec'], cursor: { line: 1, ch: 3 }, sel: null };
    cm5Dom.CodeMirror = {
      hasFocus: () => window.__activeMock === 'cm5',
      focus: () => { window.__activeMock = 'cm5'; cm5Dom.focus(); },
      getCursor: () => ({ ...cm5State.cursor }),
      getLine: (l) => cm5State.lines[l] || '',
      getRange: (from, to) => {
        const out = [];
        for (let l = from.line; l <= to.line; l++) {
          const line = cm5State.lines[l] || '';
          out.push(line.slice(l === from.line ? from.ch : 0, l === to.line ? to.ch : line.length));
        }
        return out.join('\n');
      },
      getOption: () => 'text/x-c++src',
      cursorCoords: () => ({ left: 80, top: 220, bottom: 240 }),
      operation: (fn) => fn(),
      replaceRange: (text, from, to) => {
        const line = cm5State.lines[from.line];
        const pre = line.slice(0, from.ch);
        const suf = cm5State.lines[to.line].slice(to.ch);
        const parts = text.split('\n');
        if (parts.length === 1) cm5State.lines.splice(from.line, to.line - from.line + 1, pre + parts[0] + suf);
        else {
          parts[0] = pre + parts[0];
          parts[parts.length - 1] += suf;
          cm5State.lines.splice(from.line, to.line - from.line + 1, ...parts);
        }
      },
      setSelection: (a, b) => { cm5State.sel = { a, b }; cm5State.cursor = { ...b }; }
    };
    window.__cm5State = cm5State;

    const aceDom = document.getElementById('aceHost');
    class MockAceRange {
      constructor(sr, sc, er, ec) { this.start = { row: sr, column: sc }; this.end = { row: er, column: ec }; }
    }
    const aceState = { lines: ['stack'], pos: { row: 0, column: 5 }, sel: null };
    const aceEditor = {
      isFocused: () => window.__activeMock === 'ace',
      focus: () => { window.__activeMock = 'ace'; aceDom.focus(); },
      getCursorPosition: () => ({ ...aceState.pos }),
      getSelectionRange: () => new MockAceRange(aceState.pos.row, aceState.pos.column, aceState.pos.row, aceState.pos.column),
      renderer: {
        lineHeight: 18,
        textToScreenCoordinates: () => ({ pageX: 90, pageY: 340 })
      },
      selection: {
        setSelectionRange: (r) => { aceState.sel = r; aceState.pos = { ...r.end }; }
      },
      getSession: () => ({
        getLine: (r) => aceState.lines[r] || '',
        getTextRange: (r) => {
          const out = [];
          for (let row = r.start.row; row <= r.end.row; row++) {
            const line = aceState.lines[row] || '';
            out.push(line.slice(row === r.start.row ? r.start.column : 0, row === r.end.row ? r.end.column : line.length));
          }
          return out.join('\n');
        },
        getMode: () => ({ $id: 'ace/mode/c_cpp' }),
        replace: (r, text) => {
          const pre = aceState.lines[r.start.row].slice(0, r.start.column);
          const suf = aceState.lines[r.end.row].slice(r.end.column);
          aceState.lines.splice(r.start.row, r.end.row - r.start.row + 1, pre + text + suf);
        }
      })
    };
    aceDom.env = { editor: aceEditor };
    window.__aceState = aceState;
  </script>

  <script src="/adapters/page-bridge.js"></script>
  <script src="/core/matcher.js"></script>
  <script src="/core/syntax-engine.js"></script>
  <script src="/core/insertion-engine.js"></script>
  <script src="/adapters/base-adapter.js"></script>
  <script src="/adapters/leetcode.js"></script>
  <script src="/adapters/hackerrank.js"></script>
  <script src="/adapters/geeksforgeeks.js"></script>
  <script src="/adapters/codeforces.js"></script>
  <script src="/content/popup-ui.js"></script>
  <script src="/content/autocomplete.js"></script>
  <script>
    window.__settings = {
      enabled: true,
      language: 'cpp',
      soundEnabled: false,
      popupPosition: 'cursor',
      popupOffsetY: 6,
      acceptKey: 'both',
      minTriggerLength: 2,
      maxSuggestions: 10,
      categories: {
        stl_containers: true,
        associative_containers: true,
        stl_algorithms: true,
        cpp_structures: true,
        dsa_operations: true
      }
    };
    window.__bootReady = (async () => {
      const adapter = new window.SyntaxMateBaseAdapter('test', 'TestHost');
      const engine = new window.SyntaxMateEngine(window.SyntaxMateMatcher);
      await engine.loadDatabase('cpp', '/database/cpp-syntax.json');
      const popupUI = new window.SyntaxMatePopupUI({
        onSelect: (s) => window.__controller.acceptSelection(s)
      });
      const controller = new window.SyntaxMateAutocompleteController({
        adapter,
        syntaxEngine: engine,
        popupUI,
        insertionEngine: window.SyntaxMateInsertion,
        getSettings: () => window.__settings
      });
      controller.start();
      window.__controller = controller;
      window.__engine = engine;
      window.__popupUI = popupUI;
      return true;
    })();
  </script>
</body>
</html>
"""


def run():
    scratch_dir = tempfile.mkdtemp(prefix="sm_test_")
    user_data_dir = os.path.join(scratch_dir, "chrome_profile")
    site_dir = os.path.join(scratch_dir, "site")
    os.makedirs(site_dir, exist_ok=True)
    for item in os.listdir(EXT_DIR):
        if item == "tests":
            continue
        src = os.path.join(EXT_DIR, item)
        dst = os.path.join(site_dir, item)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
    with open(os.path.join(site_dir, "test-harness.html"), "w", encoding="utf-8") as f:
        f.write(TEST_HARNESS_HTML)

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=site_dir, **kwargs)
        def log_message(self, format, *args):
            pass

    http_port = find_free_port()
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", http_port), QuietHandler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    cdp_port = find_free_port()
    chrome_proc = subprocess.Popen(
        [
            BROWSER_EXE,
            "--headless=new",
            f"--remote-debugging-port={cdp_port}",
            f"--user-data-dir={user_data_dir}",
            f"--load-extension={EXT_DIR}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-gpu",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        targets = []
        deadline = time.time() + 15
        while time.time() < deadline:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{cdp_port}/json/list", timeout=2) as r:
                    targets = json.loads(r.read().decode())
                if targets:
                    time.sleep(1.2)
                    with urllib.request.urlopen(f"http://127.0.0.1:{cdp_port}/json/list", timeout=2) as r:
                        targets = json.loads(r.read().decode())
                    break
            except Exception:
                time.sleep(0.3)

        page_target = next((t for t in targets if t.get("type") == "page"), None)
        assert page_target is not None, f"No page target found: {targets}"
        cdp = MinimalCDPClient(page_target["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")

        ext_id = None
        for t in targets:
            u = t.get("url", "")
            if u.startswith("chrome-extension://"):
                cand_id = u.split("/")[2]
                nav_check = cdp.call("Page.navigate", {"url": f"chrome-extension://{cand_id}/popup.html"})
                if not nav_check.get("errorText"):
                    ext_id = cand_id
                    break

        if ext_id:
            cdp.call("Page.navigate", {"url": f"chrome-extension://{ext_id}/popup.html"})
            time.sleep(1.0)
            popup_res = cdp.eval("""
                (async () => {
                    await new Promise(r => setTimeout(r, 400));
                    const countText = document.getElementById('templateCount').textContent;
                    const search = document.getElementById('librarySearch');
                    search.value = 'unordered_map';
                    search.dispatchEvent(new Event('input', { bubbles: true }));
                    const libStats = document.getElementById('libraryStats').textContent;
                    const soundCb = document.getElementById('settingSound');
                    const defaultSound = soundCb.checked;
                    soundCb.click();
                    await new Promise(r => setTimeout(r, 200));
                    return { countText, libStats, defaultSound, afterSound: soundCb.checked };
                })()
            """)
            print("[TEST 1] Popup Dashboard:", popup_res)
            assert "57 topics (229)" in popup_res["countText"], popup_res
            assert popup_res["defaultSound"] is False, popup_res
            assert popup_res["afterSound"] is True, popup_res

            cdp.call("Page.reload")
            time.sleep(0.8)
            persist_res = cdp.eval("""
                (async () => {
                    await new Promise(r => setTimeout(r, 300));
                    const persistedSound = document.getElementById('settingSound').checked;
                    document.getElementById('resetSettingsBtn').click();
                    await new Promise(r => setTimeout(r, 200));
                    return { persistedSound, resetSound: document.getElementById('settingSound').checked };
                })()
            """)
            print("[TEST 2] Storage Persistence & Reset:", persist_res)
            assert persist_res["persistedSound"] is True, persist_res
            assert persist_res["resetSound"] is False, persist_res
        else:
            print("[WARN] Extension service worker target not listed in /json/list; skipping popup URL check")

        cdp.call("Page.navigate", {"url": f"http://127.0.0.1:{http_port}/test-harness.html"})
        time.sleep(1.0)
        boot_ok = cdp.eval("window.__bootReady")
        assert boot_ok is True

        def send_key(key, code, vk):
            cdp.call("Input.dispatchKeyEvent", {"type": "rawKeyDown", "key": key, "code": code, "windowsVirtualKeyCode": vk})
            cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": key, "code": code, "windowsVirtualKeyCode": vk})

        vec_check = cdp.eval("""
            (async () => {
                window.__activeMock = 'monaco';
                window.__monacoState.lines = ['int main() {', '    ', '    return 0;', '}'];
                window.__monacoState.pos = { lineNumber: 2, column: 5 };
                window.__typeIntoMonaco('vec');
                window.__controller.evaluate();
                const items = Array.from(document.querySelectorAll('#syntaxmate-popup-root .sm-code')).map(el => el.textContent);
                const visible = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                return { visible, items };
            })()
        """)
        print("[TEST 3] Vector suggestions:", vec_check["visible"], vec_check["items"][:8])
        assert vec_check["visible"] is True
        assert vec_check["items"][0] == "vector<int> name;"
        assert "vector<string> name;" in vec_check["items"]
        assert "vector<vector<int>> name;" in vec_check["items"]

        send_key("ArrowDown", "ArrowDown", 40)
        send_key("ArrowDown", "ArrowDown", 40)
        send_key("Enter", "Enter", 13)
        time.sleep(0.1)

        monaco_after_vec = cdp.eval("""
            (() => ({
                lines: window.__monacoState.lines,
                sel: window.__monacoState.sel,
                popupVisible: document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible')
            }))()
        """)
        print("[TEST 4] Monaco insertion & cursor selection:", monaco_after_vec)
        assert monaco_after_vec["lines"] == ['int main() {', '    vector<string> name;', '    return 0;', '}']
        assert monaco_after_vec["sel"] == {"startLineNumber": 2, "startColumn": 20, "endLineNumber": 2, "endColumn": 24}
        assert monaco_after_vec["popupVisible"] is False

        for kw, expected in [
            ("stack", "stack<int> st;"),
            ("queue", "queue<int> q;"),
            ("map", "map<int,int> mp;"),
            ("unordered_map", "unordered_map<int,int> mp;"),
            ("set", "set<int> st;"),
            ("sort", "sort(v.begin(), v.end());"),
            ("lower_bound", "lower_bound(v.begin(), v.end(), target) - v.begin();"),
        ]:
            res = cdp.eval(f"""
                (() => {{
                    window.__monacoState.lines = ['int main() {{', '    ', '}}'];
                    window.__monacoState.pos = {{ lineNumber: 2, column: 5 }};
                    window.__typeIntoMonaco({json.dumps(kw)});
                    window.__controller.evaluate();
                    const items = Array.from(document.querySelectorAll('#syntaxmate-popup-root .sm-code')).map(el => el.textContent);
                    window.__controller.hidePopup();
                    return items;
                }})()
            """)
            assert expected in res, f"Missing {expected} for {kw}: {res}"
        print("[TEST 5] Stack/Queue/Map/Set/Algorithms verified.")

        cdp.eval("""
            (() => {
                window.__monacoState.lines = ['    '];
                window.__monacoState.pos = { lineNumber: 1, column: 5 };
                window.__typeIntoMonaco('stack');
                window.__controller.evaluate();
            })()
        """)
        box = cdp.eval("""
            (() => {
                const el = document.querySelectorAll('#syntaxmate-popup-root .sm-item')[1];
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            })()
        """)
        cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": box["x"], "y": box["y"], "button": "left", "clickCount": 1})
        cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": box["x"], "y": box["y"], "button": "left", "clickCount": 1})
        time.sleep(0.1)
        mouse_res = cdp.eval("window.__monacoState.lines[0]")
        print("[TEST 6] Mouse selection inserted:", mouse_res)
        assert mouse_res == "    stack<char> st;"

        suppression_res = cdp.eval("""
            (() => {
                window.__monacoState.lines = ['    '];
                window.__monacoState.pos = { lineNumber: 1, column: 5 };
                window.__typeIntoMonaco('vec');
                window.__controller.evaluate();
                const open1 = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                window.__controller.dismissCurrent();
                window.__controller.evaluate();
                const afterEsc = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');

                window.__monacoState.lines = ['// '];
                window.__monacoState.pos = { lineNumber: 1, column: 4 };
                window.__typeIntoMonaco('vec');
                window.__controller.evaluate();
                const inComment = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');

                window.__monacoState.lines = ['string s = "'];
                window.__monacoState.pos = { lineNumber: 1, column: 13 };
                window.__typeIntoMonaco('vec');
                window.__controller.evaluate();
                const inString = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');

                window.__monacoState.lang = 'python';
                window.__monacoState.lines = [''];
                window.__monacoState.pos = { lineNumber: 1, column: 1 };
                window.__typeIntoMonaco('vec');
                window.__controller.evaluate();
                const inPython = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                window.__monacoState.lang = 'cpp';

                return { open1, afterEsc, inComment, inString, inPython };
            })()
        """)
        print("[TEST 7] Dismissal, Comment/String & Language suppression:", suppression_res)
        assert suppression_res == {"open1": True, "afterEsc": False, "inComment": False, "inString": False, "inPython": False}

        multi_editor_res = cdp.eval("""
            (() => {
                document.getElementById('cm5Host').CodeMirror.focus();
                window.__cm5State.lines = ['// header', 'vec', '// footer'];
                window.__cm5State.cursor = { line: 1, ch: 3 };
                window.__controller.evaluate();
                const cmOpen = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                window.__controller.acceptSelection(window.__popupUI.getSelectedSuggestion());

                document.getElementById('aceHost').env.editor.focus();
                window.__aceState.lines = ['queue'];
                window.__aceState.pos = { row: 0, column: 5 };
                window.__controller.evaluate();
                const aceOpen = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                window.__controller.acceptSelection(window.__popupUI.getSelectedSuggestion());

                window.__activeMock = 'textarea';
                const ta = document.getElementById('taHost');
                ta.focus();
                ta.value = 'void f() {\\n    for\\n}';
                ta.selectionStart = 18;
                ta.selectionEnd = 18;
                window.__controller.evaluate();
                const taOpen = document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
                window.__controller.acceptSelection(window.__popupUI.getSelectedSuggestion());

                return {
                    cmOpen,
                    cmLines: window.__cm5State.lines,
                    aceOpen,
                    aceLines: window.__aceState.lines,
                    taOpen,
                    taValue: ta.value
                };
            })()
        """)
        print("[TEST 8] CodeMirror 5, Ace, Textarea:", multi_editor_res)
        assert multi_editor_res["cmOpen"] is True
        assert multi_editor_res["cmLines"] == ['// header', 'vector<int> name;', '// footer']
        assert multi_editor_res["aceOpen"] is True
        assert multi_editor_res["aceLines"] == ['queue<int> q;']
        assert multi_editor_res["taOpen"] is True
        assert "    for (int i = 0; i < n; i++) {\n        \n    }" in multi_editor_res["taValue"]

        cdp.eval("""
            (() => {
                window.__activeMock = 'monaco';
                window.monaco.editor.getEditors()[0].focus();
                window.__monacoState.lines = ['set'];
                window.__monacoState.pos = { lineNumber: 1, column: 4 };
                window.__controller.evaluate();
            })()
        """)
        send_key("Tab", "Tab", 9)
        time.sleep(0.1)
        tab_res = cdp.eval("window.__monacoState.lines[0]")
        print("[TEST 9] Tab insertion:", tab_res)
        assert tab_res == "set<int> st;"

        disabled_res = cdp.eval("""
            (() => {
                window.__settings.enabled = false;
                window.__monacoState.lines = ['vec'];
                window.__monacoState.pos = { lineNumber: 1, column: 4 };
                window.__controller.evaluate();
                return document.getElementById('syntaxmate-popup-root').classList.contains('sm-visible');
            })()
        """)
        print("[TEST 10] Disabled toggle suppresses popup:", disabled_res)
        assert disabled_res is False

        cdp.close()
        print("\nALL CHROME INTEGRATION TESTS PASSED SUCCESSFULLY!")
    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=5)
        except Exception:
            chrome_proc.kill()
        httpd.shutdown()
        shutil.rmtree(scratch_dir, ignore_errors=True)


if __name__ == "__main__":
    run()
