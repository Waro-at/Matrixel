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
    outer_h = float(data.get("outerHeight", vh))
    dpr = float(data.get("dpr", 1.0)) or 1.0

    display = Gdk.Display.get_default()
    root_win = Gdk.get_default_root_window()
    if not display or not root_win:
        print(json.dumps({"ok": False, "error": "No X11/Gdk display"}))
        return

    gdk_scale = float(max(1, int(root_win.get_scale_factor() or 1)))
    # Gdk.pixbuf_get_from_window erwartet logische Gdk-Koordinaten und liefert automatisch physische 4K-Pixel!
    rw_log_w = max(320, int(round(root_win.get_width() / gdk_scale)))
    rw_log_h = max(240, int(round(root_win.get_height() / gdk_scale)))

    seat = display.get_default_seat()
    pointer = seat.get_pointer() if seat else None
    if pointer:
        _, root_x, root_y = pointer.get_position()
    else:
        _, root_x, root_y, _ = root_win.get_pointer()

    mon = None
    if hasattr(display, "get_monitor_at_point"):
        ref_x = int(root_x) if (client_x > 0 or client_y > 0) else int(win_x + max(40, vw / 2))
        ref_y = int(root_y) if (client_x > 0 or client_y > 0) else int(win_y + max(40, vh / 2))
        mon = display.get_monitor_at_point(ref_x, ref_y)

    mon_x, mon_y, mon_w, mon_h = 0, 0, rw_log_w, rw_log_h
    if mon is not None:
        geom = mon.get_geometry()
        gdk_scale = float(max(1, int(mon.get_scale_factor() or gdk_scale)))
        mon_x, mon_y, mon_w, mon_h = int(geom.x), int(geom.y), int(geom.width), int(geom.height)

    # Berücksichtigt auch Couch-Browser-Zoom (z.B. 125% / 150% auf 4K-TV)!
    css_to_gdk = dpr / gdk_scale if dpr > 0 else 1.0
    if abs(css_to_gdk - 1.0) < 0.04:
        css_to_gdk = 1.0

    eff_vw = int(round(vw * css_to_gdk))
    eff_vh = int(round(vh * css_to_gdk))

    if client_x > 0 and client_y > 0:
        x0 = int(round(root_x - client_x * css_to_gdk))
        y0 = int(round(root_y - client_y * css_to_gdk))
    else:
        chrome_top = max(0.0, (outer_h - vh) * css_to_gdk)
        x0 = int(round(win_x * css_to_gdk))
        y0 = int(round(win_y * css_to_gdk + chrome_top))

    x0 = max(mon_x, min(x0, mon_x + mon_w - 20))
    y0 = max(mon_y, min(y0, mon_y + mon_h - 20))
    w = max(20, min(eff_vw, (mon_x + mon_w) - x0))
    h = max(20, min(eff_vh, (mon_y + mon_h) - y0))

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
