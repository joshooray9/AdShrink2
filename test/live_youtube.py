# Live check on real YouTube: loads AdShrink in Chromium, plays a video, waits for an ad,
# and saves screenshots plus a video recording of what happens.
# Needs youtube.com, googlevideo.com and ytimg.com reachable from this machine.
import os, sys, tempfile, time, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/adshrink-live"
URL = sys.argv[1] if len(sys.argv) > 1 else "https://www.youtube.com/watch?v=jNQXAC9IVRw"
os.makedirs(OUT, exist_ok=True)

STATE_JS = """()=>{const p=document.querySelector('#movie_player'),v=p&&p.querySelector('video');
 return p?{ad:p.classList.contains('ad-showing'),shrunk:p.classList.contains('adshrink-active'),
 muted:v?v.muted:null,badge:(p.querySelector('.adshrink-badge')||{}).textContent||null,t:v?Math.round(v.currentTime):null}:null}"""

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=False,
        viewport={"width": 1280, "height": 800}, record_video_dir=OUT,
        args=["--headless=new", f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}",
              "--autoplay-policy=no-user-gesture-required"])
    pg = ctx.new_page()
    pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
    for label in ["Accept all", "Reject all", "I agree"]:
        try: pg.get_by_role("button", name=label).first.click(timeout=3000); break
        except Exception: pass
    pg.wait_for_timeout(4000)
    pg.screenshot(path=f"{OUT}/1-start.png")
    try: pg.click("#movie_player", timeout=3000)
    except Exception: pass
    seen_ad = False; log = []
    end = time.time() + 120
    while time.time() < end:
        st = pg.evaluate(STATE_JS); log.append(st)
        if st and st["ad"] and not seen_ad:
            seen_ad = True; pg.wait_for_timeout(1200); pg.screenshot(path=f"{OUT}/2-during-ad.png")
        if seen_ad and st and not st["ad"]:
            pg.wait_for_timeout(1500); pg.screenshot(path=f"{OUT}/3-after-ad.png"); break
        pg.wait_for_timeout(500)
    if not seen_ad: pg.screenshot(path=f"{OUT}/2-no-ad.png")
    print(json.dumps({"saw_ad": seen_ad, "last": log[-1] if log else None, "samples": len(log)}))
    ctx.close()
