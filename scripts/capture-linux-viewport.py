#!/usr/bin/env python3
import sys, json, base64
import gi
gi.require_version('Gdk', '3.0')
from gi.repository import Gdk

def main():
    raw = sys.stdin.read()
    data = json.loads(raw) if raw.strip() else {}
    client_x = float(data.get("clientX", 0))
    client_y = float(data.get("clientY", 0))
    vw = int(round(float(data.get("vw", 1280))))
    vh = int(round(float(data.get("vh", 800))))
    dpr = float(data.get("dpr", 1.0))

    display = Gdk.Display.get_default()
    root_win = Gdk.get_default_root_window()
    if not display or not root_win:
        print(json.dumps({"ok": False, "error": "No X11/Gdk display"}))
        return

    seat = display.get_default_seat()
    pointer = seat.get_pointer() if seat else None
    if pointer:
        _, root_x, root_y = pointer.get_position()
    else:
        _, root_x, root_y, _ = root_win.get_pointer()

    scale = root_win.get_scale_factor()
    eff_dpr = dpr if dpr >= 1.0 else 1.0

    # Berechne die exakte linke obere Ecke (0,0) des Browser-Viewports auf dem Monitor
    if client_x > 0 and client_y > 0:
        x0 = int(round(root_x - client_x))
        y0 = int(round(root_y - client_y))
    else:
        x0, y0 = 0, 0

    rw_w = root_win.get_width()
    rw_h = root_win.get_height()
    x0 = max(0, min(x0, rw_w - 10))
    y0 = max(0, min(y0, rw_h - 10))
    w = max(10, min(vw, rw_w - x0))
    h = max(10, min(vh, rw_h - y0))

    pixbuf = Gdk.pixbuf_get_from_window(root_win, x0, y0, w, h)
    if not pixbuf:
        print(json.dumps({"ok": False, "error": "pixbuf_get_from_window failed"}))
        return

    ok, buf = pixbuf.save_to_bufferv("png", [], [])
    if not ok:
        print(json.dumps({"ok": False, "error": "save_to_bufferv failed"}))
        return

    b64 = base64.b64encode(buf).decode("ascii")
    print(json.dumps({
        "ok": True,
        "width": w,
        "height": h,
        "dataUrl": f"data:image/png;base64,{b64}"
    }))

if __name__ == "__main__":
    main()
