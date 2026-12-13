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
    vw = float(data.get("vw", 1280))
    vh = float(data.get("vh", 800))
    win_x = float(data.get("screenX", 0))
    win_y = float(data.get("screenY", 0))
    outer_w = float(data.get("outerWidth", vw))
    outer_h = float(data.get("outerHeight", vh))

    display = Gdk.Display.get_default()
    root_win = Gdk.get_default_root_window()
    if not display or not root_win:
        print(json.dumps({"ok": False, "error": "No X11/Gdk display"}))
        return

    rw_w = root_win.get_width()
    rw_h = root_win.get_height()

    seat = display.get_default_seat()
    pointer = seat.get_pointer() if seat else None
    if pointer:
        _, root_x, root_y = pointer.get_position()
    else:
        _, root_x, root_y, _ = root_win.get_pointer()

    # Aktiven Monitor ermitteln (verhindert schwarze Ränder bei 2 Monitoren!)
    mon = None
    if hasattr(display, "get_monitor_at_point"):
        ref_x = int(root_x) if (client_x > 0 or client_y > 0) else int(win_x + max(40, vw / 2))
        ref_y = int(root_y) if (client_x > 0 or client_y > 0) else int(win_y + max(40, vh / 2))
        mon = display.get_monitor_at_point(ref_x, ref_y)

    mon_x, mon_y, mon_w, mon_h = 0, 0, rw_w, rw_h
    scale = 1.0
    if mon is not None:
        geom = mon.get_geometry()
        sf = max(1, int(mon.get_scale_factor() or 1))
        # Prüfen ob Gdk bereits physische oder logische Koordinaten liefert
        if geom.width * sf <= rw_w and sf > 1 and outer_w <= geom.width * 1.05:
            scale = float(sf)
        mon_x = int(geom.x * scale)
        mon_y = int(geom.y * scale)
        mon_w = int(geom.width * scale)
        mon_h = int(geom.height * scale)

    eff_vw = int(round(vw * scale))
    eff_vh = int(round(vh * scale))

    if client_x > 0 and client_y > 0:
        x0 = int(round(root_x - client_x * scale))
        y0 = int(round(root_y - client_y * scale))
    else:
        chrome_top = max(0.0, outer_h - vh)
        x0 = int(round(win_x * scale))
        y0 = int(round((win_y + chrome_top) * scale))

    x0 = max(mon_x, min(x0, mon_x + mon_w - 20))
    y0 = max(mon_y, min(y0, mon_y + mon_h - 20))
    w = max(20, min(eff_vw, (mon_x + mon_w) - x0, rw_w - x0))
    h = max(20, min(eff_vh, (mon_y + mon_h) - y0, rw_h - y0))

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
        "width": pixbuf.get_width(),
        "height": pixbuf.get_height(),
        "dataUrl": f"data:image/png;base64,{b64}"
    }))

if __name__ == "__main__":
    main()
