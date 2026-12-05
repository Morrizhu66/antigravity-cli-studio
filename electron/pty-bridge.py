#!/usr/bin/env python3
"""
Lightweight stdlib PTY bridge for Antigravity CLI Studio.
Reads NDJSON commands on stdin:
  {"type": "input", "data": "<utf8>"}
  {"type": "resize", "cols": 80, "rows": 24}
Emits NDJSON events on stdout:
  {"type": "output", "data": "<base64>"}
  {"type": "exit", "code": 0}
"""

import base64
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios


def set_winsize(fd: int, rows: int, cols: int) -> None:
    rows = max(4, min(rows, 500))
    cols = max(10, min(cols, 500))
    winsize = struct.pack("HHHH", rows, cols, 0, 0)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)


def main() -> int:
    if len(sys.argv) < 2:
        sys.stderr.write("Usage: pty-bridge.py <cwd> [cmd...]\n")
        return 2

    cwd = sys.argv[1]
    cmd = sys.argv[2:]
    if not cmd:
        shell = os.environ.get("SHELL") or "/bin/zsh"
        cmd = [shell, "-l"]

    pid, master_fd = pty.fork()
    if pid == 0:
        try:
            if os.path.isdir(cwd):
                os.chdir(cwd)
        except Exception:
            pass
        os.environ.setdefault("TERM", "xterm-256color")
        os.environ.setdefault("COLORTERM", "truecolor")
        os.execvp(cmd[0], cmd)
        os._exit(127)

    set_winsize(master_fd, 30, 100)

    def handle_sigterm(_signum, _frame):
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError:
            pass

    signal.signal(signal.SIGTERM, handle_sigterm)
    signal.signal(signal.SIGINT, handle_sigterm)

    stdin_fd = sys.stdin.fileno()
    stdin_buf = b""
    stdin_open = True

    def emit(obj: dict) -> None:
        sys.stdout.write(json.dumps(obj) + "\n")
        sys.stdout.flush()

    while True:
        rlist = [master_fd]
        if stdin_open:
            rlist.append(stdin_fd)
        try:
            ready, _, _ = select.select(rlist, [], [], 0.25)
        except InterruptedError:
            continue
        except ValueError:
            break

        if master_fd in ready:
            try:
                chunk = os.read(master_fd, 16384)
            except OSError:
                chunk = b""
            if not chunk:
                break
            emit({"type": "output", "data": base64.b64encode(chunk).decode("ascii")})

        if stdin_fd in ready:
            try:
                raw = os.read(stdin_fd, 8192)
            except OSError:
                raw = b""
            if not raw:
                stdin_open = False
            else:
                stdin_buf += raw
                while b"\n" in stdin_buf:
                    line, stdin_buf = stdin_buf.split(b"\n", 1)
                    if not line.strip():
                        continue
                    try:
                        msg = json.loads(line.decode("utf-8"))
                    except Exception:
                        continue
                    mtype = msg.get("type")
                    if mtype == "input":
                        data = msg.get("data", "")
                        if isinstance(data, str) and data:
                            try:
                                os.write(master_fd, data.encode("utf-8"))
                            except OSError:
                                pass
                    elif mtype == "resize":
                        try:
                            set_winsize(
                                master_fd,
                                int(msg.get("rows", 30)),
                                int(msg.get("cols", 100)),
                            )
                        except Exception:
                            pass

        # Check if child exited
        try:
            wpid, status = os.waitpid(pid, os.WNOHANG)
            if wpid == pid:
                # Drain remaining master_fd bytes
                while True:
                    try:
                        r, _, _ = select.select([master_fd], [], [], 0.02)
                        if not r:
                            break
                        tail = os.read(master_fd, 16384)
                        if not tail:
                            break
                        emit({"type": "output", "data": base64.b64encode(tail).decode("ascii")})
                    except OSError:
                        break
                code = os.waitstatus_to_exitcode(status) if hasattr(os, "waitstatus_to_exitcode") else (status >> 8)
                emit({"type": "exit", "code": code})
                try:
                    os.close(master_fd)
                except OSError:
                    pass
                return 0
        except ChildProcessError:
            emit({"type": "exit", "code": 0})
            return 0

    try:
        _, status = os.waitpid(pid, 0)
        code = os.waitstatus_to_exitcode(status) if hasattr(os, "waitstatus_to_exitcode") else (status >> 8)
    except Exception:
        code = 0
    emit({"type": "exit", "code": code})
    try:
        os.close(master_fd)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
