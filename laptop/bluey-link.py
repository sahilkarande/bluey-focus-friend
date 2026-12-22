#!/usr/bin/env python3
"""Bluey USB link — no USB debugging needed.

Uses Android Open Accessory (AOA), the standard car docks use:
  1. When an Android phone is plugged in, ask it to switch into "accessory mode"
     and introduce ourselves as the "Bluey" accessory. Android then opens the
     Bluey app by itself.
  2. Read live data from the GNOME extension (ws://127.0.0.1:8765/ws) and
     stream it to the phone over the USB cable, one JSON message per line.

No third-party packages: talks to the kernel's usbfs directly.
"""
import base64
import ctypes
import errno
import fcntl
import glob
import os
import re
import socket
import struct
import sys
import time

ACCESSORY = {  # must match android/res/xml/accessory_filter.xml
    0: "Bluey",                  # manufacturer
    1: "BlueyLink",              # model
    2: "Bluey focus friend",     # description
    3: "1.0",                    # version
    4: "https://github.com/",    # shown only if the app is missing
    5: "0001",                   # serial
}
GOOGLE = 0x18D1
AOA_PIDS = {0x2D00, 0x2D01, 0x2D04, 0x2D05}   # accessory (+adb/+audio)
WS_HOST, WS_PORT = "127.0.0.1", 8765


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- usbfs ioctls
def _iowr(nr, size):
    return (3 << 30) | (size << 16) | (ord("U") << 8) | nr


def _ior(nr, size):
    return (2 << 30) | (size << 16) | (ord("U") << 8) | nr


USBDEVFS_CONTROL = _iowr(0, 24)
USBDEVFS_BULK = _iowr(2, 24)
USBDEVFS_CLAIMINTERFACE = _ior(15, 4)
USBDEVFS_RELEASEINTERFACE = _ior(16, 4)


def control(fd, req_type, req, value, index, data=b"", length=0, timeout=1000):
    buf = ctypes.create_string_buffer(max(len(data), length, 1))
    if data:
        ctypes.memmove(buf, data, len(data))
    st = struct.pack("BBHHHI4xQ", req_type, req, value, index, len(data) or length,
                     timeout, ctypes.addressof(buf))
    st = bytearray(st)
    n = fcntl.ioctl(fd, USBDEVFS_CONTROL, st)
    return buf.raw[:n] if req_type & 0x80 else n


def bulk(fd, ep, data, timeout=300):
    buf = ctypes.create_string_buffer(data, len(data))
    st = bytearray(struct.pack("III4xQ", ep, len(data), timeout, ctypes.addressof(buf)))
    return fcntl.ioctl(fd, USBDEVFS_BULK, st)


# ---------------------------------------------------------------- device discovery
def android_vendors():
    """Phone vendor IDs from the system's Android udev rules, plus a few well-known ones."""
    vendors = {0x18D1, 0x04E8, 0x22D9, 0x2A70, 0x2717, 0x2D95, 0x22B8, 0x12D1, 0x1004,
               0x0FCE, 0x0BB4, 0x0B05, 0x17EF, 0x19D2, 0x2E04, 0x1EBF, 0x2B4C, 0x29A9}
    for f in glob.glob("/lib/udev/rules.d/*android*.rules") + glob.glob("/etc/udev/rules.d/*android*.rules"):
        try:
            for m in re.finditer(r'idVendor}=="([0-9a-fA-F]{4})"', open(f).read()):
                vendors.add(int(m.group(1), 16))
        except OSError:
            pass
    return vendors


def read(path):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return None


def usb_devices():
    for d in glob.glob("/sys/bus/usb/devices/*"):
        name = os.path.basename(d)
        if ":" in name or name.startswith("usb"):
            continue
        vid, pid = read(f"{d}/idVendor"), read(f"{d}/idProduct")
        bus, dev = read(f"{d}/busnum"), read(f"{d}/devnum")
        if not (vid and pid and bus and dev):
            continue
        yield {"sys": d, "name": name, "vid": int(vid, 16), "pid": int(pid, 16),
               "node": f"/dev/bus/usb/{int(bus):03d}/{int(dev):03d}", "key": f"{bus}:{dev}"}


def looks_like_phone(dev, vendors):
    if read(f"{dev['sys']}/bDeviceClass") in ("09", "e0"):      # hubs, bluetooth
        return False
    classes = []
    for itf in glob.glob(f"{dev['sys']}/{dev['name']}:*"):
        cls = read(f"{itf}/bInterfaceClass")
        sub = read(f"{itf}/bInterfaceSubClass")
        proto = read(f"{itf}/bInterfaceProtocol")
        name = (read(f"{itf}/interface") or "").upper()
        # what Android exposes: MTP/PTP, RNDIS tethering, NCM, adb
        if cls == "06" or (cls == "e0" and proto == "03") or (cls == "ff" and sub == "42") \
                or "MTP" in name or "RNDIS" in name:
            return True
        classes.append(cls)
    # known phone maker, and nothing that marks it as a mouse/camera/audio/bluetooth device
    return dev["vid"] in vendors and not any(c in ("01", "03", "0e", "e0") for c in classes)
    return False


def switch_to_accessory(dev):
    """Ask the phone to restart its USB in accessory mode as 'Bluey'."""
    try:
        fd = os.open(dev["node"], os.O_RDWR)
    except OSError as e:
        log(f"cannot open {dev['node']}: {e}")
        return False
    try:
        proto = control(fd, 0xC0, 51, 0, 0, length=2)
        version = struct.unpack("<H", proto)[0] if len(proto) == 2 else 0
        if version < 1:
            return False
        for idx, s in ACCESSORY.items():
            control(fd, 0x40, 52, 0, idx, s.encode() + b"\0")
        control(fd, 0x40, 53, 0, 0)
        log(f"asked {dev['vid']:04x}:{dev['pid']:04x} to switch to accessory mode (AOA v{version})")
        return True
    except OSError:
        return False   # not an Android phone (or it refused)
    finally:
        os.close(fd)


def find_accessory():
    for dev in usb_devices():
        if dev["vid"] == GOOGLE and dev["pid"] in AOA_PIDS:
            return dev
    return None


def bulk_out_endpoint(dev):
    for ep in glob.glob(f"{dev['sys']}/{dev['name']}:1.0/ep_*"):
        if read(f"{ep}/type") == "Bulk" and read(f"{ep}/direction") == "out":
            return int(os.path.basename(ep)[3:], 16)
    return 0x01


# ---------------------------------------------------------------- websocket client (receive only)
class WS:
    def __init__(self):
        self.sock = socket.create_connection((WS_HOST, WS_PORT), timeout=2)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET /ws HTTP/1.1\r\nHost: {WS_HOST}:{WS_PORT}\r\nUpgrade: websocket\r\n"
                           f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\n"
                           f"Sec-WebSocket-Version: 13\r\n\r\n").encode())
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(1024)
            if not chunk:
                raise ConnectionError("handshake failed")
            head += chunk
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise ConnectionError("not a websocket")
        self.buf = head.split(b"\r\n\r\n", 1)[1]
        self.sock.settimeout(1.0)

    def _need(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def recv(self):
        """Next text message, or None on timeout."""
        try:
            b0, b1 = self._need(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._need(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._need(8))[0]
            mask = self._need(4) if b1 & 0x80 else None
            data = self._need(n)
        except socket.timeout:
            return None
        if mask:
            data = bytes(c ^ mask[i % 4] for i, c in enumerate(data))
        op = b0 & 0x0F
        if op == 8:
            raise ConnectionError("closed by server")
        if op == 9:  # ping -> pong (client frames must be masked)
            m = os.urandom(4)
            self.sock.sendall(bytes([0x8A, 0x80 | len(data)]) + m + bytes(c ^ m[i % 4] for i, c in enumerate(data)))
            return None
        return data if op == 1 else None

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass


# ---------------------------------------------------------------- main loop
def stream(dev):
    """Phone is in accessory mode: relay extension data until it's unplugged."""
    fd = os.open(dev["node"], os.O_RDWR)
    try:
        fcntl.ioctl(fd, USBDEVFS_CLAIMINTERFACE, struct.pack("I", 0))
        ep = bulk_out_endpoint(dev)
        log(f"Bluey connected over USB (endpoint {ep:#04x})")
        ws, keep, stalled = None, {}, False
        while True:
            if ws is None:
                try:
                    ws = WS()
                except OSError:
                    ws = None
                    msg = b'{"t":"x"}'   # keep-alive so the phone knows the cable is fine
                    time.sleep(1)
            if ws is not None:
                try:
                    msg = ws.recv()
                except (OSError, ConnectionError):
                    ws.close()
                    ws = None
                    continue
                if msg is None:
                    continue
            # remember the latest info/focus so a phone that opens late still gets them
            t = msg[5:8]
            if t in (b'"i"', b'"f"'):
                keep[t] = msg
            try:
                if stalled:   # app just started reading: send what it missed
                    for m in keep.values():
                        bulk(fd, ep, m + b"\n")
                bulk(fd, ep, msg + b"\n")
                stalled = False
            except OSError as e:
                if e.errno == errno.ETIMEDOUT:
                    stalled = True        # app not open yet (e.g. waiting for "Open with Bluey?")
                    continue
                log(f"USB link lost: {e}")
                return
    finally:
        try:
            fcntl.ioctl(fd, USBDEVFS_RELEASEINTERFACE, struct.pack("I", 0))
        except OSError:
            pass
        os.close(fd)
        try:
            ws.close()
        except Exception:
            pass


def main():
    vendors = android_vendors()
    tried = {}
    log("Bluey link running — plug in your phone")
    while True:
        acc = find_accessory()
        if acc:
            try:
                stream(acc)
            except OSError as e:
                log(f"stream error: {e}")
            time.sleep(1)
            continue
        present = set()
        for dev in usb_devices():
            present.add(dev["key"])
            # ask again every 8 s: phones sometimes ignore the first request (locked, mode change in progress)
            if time.monotonic() - tried.get(dev["key"], -1e9) > 8 and looks_like_phone(dev, vendors):
                tried[dev["key"]] = time.monotonic()
                switch_to_accessory(dev)
        tried = {k: v for k, v in tried.items() if k in present}   # forget unplugged devices
        time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
