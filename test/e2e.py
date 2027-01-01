# End-to-end test: loads the real extension in Chromium and serves a mock YouTube player at youtube.com.
# The mock behaves like real YouTube where it matters: the video element doesn't fill the player,
# ads come back to back ("2 of 2"), and the Skip button ignores clicks that aren't from a real mouse.
import os, sys, tempfile, json
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html = open(os.path.join(ROOT, "test", "mock-youtube.html")).read()
webm = open(os.path.join(ROOT, "test", "ad.webm"), "rb").read()
ok = True
def check(name, cond, extra=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + (f"  ({extra})" if extra else "")); ok = ok and cond

def serve(route):
    if "/ad.webm" in route.request.url:
        # Answer byte-range requests like a real video server, so the browser can seek.
        rng = route.request.headers.get("range")
        if rng and rng.startswith("bytes="):
            a, _, b = rng[6:].partition("-")
            a = int(a or 0); b = int(b) if b else len(webm) - 1
            route.fulfill(status=206, body=webm[a:b + 1], headers={"Content-Type": "video/webm",
                "Content-Range": f"bytes {a}-{b}/{len(webm)}", "Accept-Ranges": "bytes"})
        else:
            route.fulfill(status=200, body=webm, headers={"Content-Type": "video/webm", "Accept-Ranges": "bytes"})
    else:
        route.fulfill(status=200, content_type="text/html", body=html)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=False,
        args=["--headless=new", f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}",
              "--autoplay-policy=no-user-gesture-required"])
    ctx.route("https://www.youtube.com/**", serve)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("https://www.youtube.com/watch?v=test")
    pg.wait_for_timeout(1400)
    st = pg.evaluate("""()=>{const p=document.getElementById('movie_player'),v=p.querySelector('video');
      const pr=p.getBoundingClientRect(),vr=v.getBoundingClientRect();
      return {active:p.classList.contains('adshrink-active'),muted:v.muted,
              right:Math.round(pr.right-vr.right),bottom:Math.round(pr.bottom-vr.bottom),share:+(vr.width/pr.width).toFixed(2),
              badge:!!p.querySelector('.adshrink-badge')}}""")
    print(json.dumps(st))
    pg.screenshot(path="/tmp/adshrink-during.png")
    check("ad shrunk", st["active"])
    check("pinned to bottom-right corner", st["right"] <= 20 and 60 <= st["bottom"] <= 90, f"{st['right']}px from side, {st['bottom']}px from bottom")
    check("about 28% of player width", 0.25 <= st["share"] <= 0.31, str(st["share"]))
    check("ad muted", st["muted"])
    check("badge shown", st["badge"])
    pg.wait_for_timeout(17500)
    st2 = pg.evaluate("""()=>{const p=document.getElementById('movie_player'),v=p.querySelector('video');
      return {adShowing:p.classList.contains('ad-showing'),active:p.classList.contains('adshrink-active'),muted:v.muted,log:window.log,badge:!!p.querySelector('.adshrink-badge')}}""")
    events = {m: t for m, t in st2["log"]}
    print(json.dumps(st2["log"]))
    # Since v0.4 the ads are never skipped or sped up on the real page (YouTube resets any jump,
    # and the ad must really play so it counts): each 8s ad plays out, small and muted.
    a1 = events.get("ad1 ended"); a2s = events.get("ad2 start"); a2 = events.get("ad2 ended")
    check("ad 1 played through (not blocked)", a1 is not None, f"ended {a1}ms")
    check("ad 2 of 2 played through too", a2 is not None and a2s is not None, f"ran {None if a2 is None or a2s is None else a2 - a2s}ms")
    check("back to the real video", "main video" in events and not st2["adShowing"])
    check("video restored after ad", not st2["active"] and not st2["badge"])
    check("viewer's sound restored", st2["muted"] is False)
    check("no page errors", not errs, "; ".join(errs))
    ctx.close()
sys.exit(0 if ok else 1)
