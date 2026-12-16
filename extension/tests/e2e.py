"""Runs the built extension in Chromium against a stand-in Notion that checks column names and types.
   First: mkdir -p /tmp/cert && openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/cert/k.pem -out /tmp/cert/c.pem -days 2 -subj /CN=api.notion.com
   Then:  python3 tests/e2e.py [screenshot-folder]"""
import asyncio, http.server, json, ssl, sys, threading, time, uuid, pathlib, shutil, re
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
TOKEN = "ntn_" + "a" * 40
IDS = {"tasks":"a8731f8a82504988bc6a10a77493557c","quotes":"e1147eed857b48d0a2a7be03bfd2668a","principles":"281f3c0830844e81890d8065764964dc","lessons":"b60e84bd41864b218cbef3cee9a28467"}
SCHEMA = {  # column -> type, copied from Michael's Notion on Dec 15, 2026
 "tasks":{"Task":"title","Lane":"select","Life":"select","Captured":"select","Link":"url","✅ Done":"checkbox"},
 "quotes":{"Quote":"title","Author":"rich_text","⭐ Favorite":"checkbox","Theme":"multi_select"},
 "principles":{"Principle":"title","Source":"rich_text","What it means to me":"rich_text"},
 "lessons":{"Lesson":"title","Book":"rich_text","Author":"rich_text","How I'll apply it":"rich_text"}}
OPTIONS = {"Lane":["Now","Today","Brain dump","Later","Waiting","Done"],"Life":["🏠 Personal","💼 Business"],"Captured":["📸 Paper note","⌨️ Typed","🗂️ Imported"]}
S = {"pages":{}, "down":False, "missing":set(), "log":[], "empty":False}
def rt(s): return [{"plain_text":s}]
def seed(title, lane="Today", life="🏠 Personal", pr="🟡 Medium", step="", due=None, biz=None):
    i=str(uuid.uuid4()); S["pages"][i]={"id":i,"url":f"https://app.notion.com/p/{i}","db":"tasks","archived":False,"properties":{"Task":{"title":rt(title)},"Next action":{"rich_text":rt(step) if step else []},"Lane":{"select":{"name":lane}},"Priority":{"select":{"name":pr}},"Life":{"select":{"name":life}},"Business":{"select":{"name":biz} if biz else None},"Due":{"date":{"start":due} if due else None},"Link":{"url":None},"✅ Done":{"checkbox":False}}}; return i
seed("Book the dentist cleaning",lane="Now",pr="🔴 Urgent",step="Call the office and ask for the first morning slot.",due="2026-12-10")
seed("Return the running shoes",pr="🟠 High",due="2099-01-02"); seed("Meal prep for the week"); seed("Back up the photo library"); seed("Plan Saturday's hike"); seed("Read 10 pages"); seed("Clean out the garage shelf",pr="⚪ Low"); seed("Order printer ink",pr="⚪ Low")
seed("Send the Q1 proposal",life="💼 Business",biz="Wittstock Digital",pr="🔴 Urgent")
class H(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(s,*a): pass
    def out(s,c,o):
        b=json.dumps(o).encode(); s.send_response(c); s.send_header("content-type","application/json"); s.send_header("content-length",str(len(b))); s.end_headers(); s.wfile.write(b)
    def err(s,c,code,m): s.out(c,{"object":"error","status":c,"code":code,"message":m})
    def go(s):
        n=int(s.headers.get("content-length") or 0); body=json.loads(s.rfile.read(n) or b"{}"); p=s.path.removeprefix("/v1/"); S["log"].append((s.command,p))
        if S["down"]: return s.err(503,"service_unavailable","down")
        if s.headers.get("authorization")!="Bearer "+TOKEN: return s.err(401,"unauthorized","API token is invalid.")
        m=re.match(r"databases/(\w+)(/query)?$",p)
        if m:
            db=next(k for k,v in IDS.items() if v==m[1])
            if db in S["missing"]: return s.err(404,"object_not_found","not shared")
            if not m[2]: return s.out(200,{"id":m[1]})
            rows=[] if S["empty"] else [x for x in S["pages"].values() if x["db"]=="tasks" and not x["archived"] and not x["properties"]["✅ Done"]["checkbox"] and x["properties"]["Lane"]["select"]["name"] in("Now","Today")]
            return s.out(200,{"results":rows,"has_more":False})
        if p=="pages": db=next(k for k,v in IDS.items() if v==body["parent"]["database_id"]); page=None
        else:
            page=S["pages"].get(p.split("/")[1])
            if not page: return s.err(404,"object_not_found","no page")
            db=page["db"]
        if db in S["missing"]: return s.err(404,"object_not_found","not shared")
        for k,v in body.get("properties",{}).items():
            t=SCHEMA[db].get(k)
            if not t: return s.err(400,"validation_error",f"{k} is not a property that exists.")
            if t not in v: return s.err(400,"validation_error",f"{k} is expected to be {t}.")
            if t=="select" and v[t]["name"] not in OPTIONS[k]: return s.err(400,"validation_error",f"bad option {v[t]}")
            if t in("title","rich_text"): v[t]=[{**r,"plain_text":r["text"]["content"]} for r in v[t]]
        if not page:
            i=str(uuid.uuid4()); page={"id":i,"url":f"https://app.notion.com/p/{i}","db":db,"archived":False,"properties":{"✅ Done":{"checkbox":False}} if db=="tasks" else {},"children":body.get("children",[])}; S["pages"][i]=page
        page["properties"].update(body.get("properties",{})); page["archived"]=body.get("archived",page["archived"]); s.out(200,page)
    do_GET=do_POST=do_PATCH=go
class Site(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a): pass
    def do_GET(s):
        s.send_response(200); s.send_header("content-type","text/html"); s.end_headers(); s.wfile.write(b"<title>A good article</title><body><p id=q>Discipline equals freedom.</p><a id=l href='http://www.timesink.test:8090/watch?v=1&t=2'>go</a></body>")
n=http.server.ThreadingHTTPServer(("127.0.0.1",8443),H); c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain("/tmp/cert/c.pem","/tmp/cert/k.pem"); n.socket=c.wrap_socket(n.socket,server_side=True); threading.Thread(target=n.serve_forever,daemon=True).start()
w=http.server.ThreadingHTTPServer(("127.0.0.1",8090),Site); threading.Thread(target=w.serve_forever,daemon=True).start()
passed=0
def ok(name,cond,extra=""):
    global passed
    print("ok  " if cond else "FAIL", name, extra if not cond else ""); passed+=bool(cond)
    if not cond: FAILS.append(name)
FAILS=[]
def find(db,title): return [x for x in S["pages"].values() if x["db"]==db and not x["archived"] and any("".join(r["plain_text"] for r in v.get("title",[]))==title for v in x["properties"].values())]
async def main():
    # Test copy only: grants site access up front, because a test can't press Chrome's Allow button.
    ext=pathlib.Path("/tmp/lu-ext"); shutil.rmtree(ext,ignore_errors=True); shutil.copytree(ROOT/"dist",ext)
    mf=json.loads((ext/"manifest.json").read_text()); mf["host_permissions"]+=["*://*/*"]; (ext/"manifest.json").write_text(json.dumps(mf))
    shutil.rmtree("/tmp/lu-prof",ignore_errors=True)
    async with async_playwright() as p:
        ctx=await p.chromium.launch_persistent_context("/tmp/lu-prof",channel="chromium",headless=True,viewport={"width":380,"height":800},device_scale_factor=2,ignore_https_errors=True,
            args=[f"--disable-extensions-except={ext}",f"--load-extension={ext}","--no-sandbox","--no-proxy-server","--ignore-certificate-errors","--host-resolver-rules=MAP api.notion.com:443 127.0.0.1:8443, MAP *.timesink.test 127.0.0.1, MAP site.test 127.0.0.1"])
        sw=ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        base=sw.url.rsplit("/",1)[0]; await asyncio.sleep(1)
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m:errs.append(m.text) if m.type=="error" and "Failed to load resource" not in m.text else None)
        async def shot(name):
            if SHOTS: await asyncio.sleep(.5); await pg.screenshot(path=SHOTS/f"{name}.png")
        st=lambda k: sw.evaluate("k=>chrome.storage.local.get(k).then(r=>r[k])",k)
        await pg.goto(base+"/sidepanel.html"); await pg.wait_for_selector("text=Connect your Notion"); await shot("01-setup")
        await pg.fill("#token","hello"); await pg.click("text=Connect >> nth=-1"); ok("bad token is explained",await pg.is_visible("text=That isn't a Notion token"))
        await pg.fill("#token","ntn_"+"b"*40); await pg.click("button:has-text('Connect')"); await pg.wait_for_selector("text=didn't accept"); ok("wrong token is refused",not await st("token"))
        await pg.fill("#token",TOKEN); await pg.click("button:has-text('Connect')"); await pg.wait_for_selector("h1:has-text('Book the dentist')"); ok("Now + Urgent task leads",True); await shot("02-today")
        ok("work tasks hidden under Personal",not await pg.is_visible("text=Send the Q1 proposal"))
        await pg.click("text=Skip for now"); ok("skip shows the next one",await pg.is_visible("h1:has-text('Return the running shoes')"))
        await pg.click("button:has-text('Mark done')"); await pg.wait_for_selector("text=Undo"); await asyncio.sleep(.5)
        pid=[x for x in S["pages"].values() if x["properties"].get("Task") and x["properties"]["Task"]["title"][0]["plain_text"]=="Return the running shoes"][0]
        ok("done writes both Done and Lane",pid["properties"]["✅ Done"]["checkbox"] and pid["properties"]["Lane"]["select"]["name"]=="Done"); await shot("03-done")
        await pg.click("text=Undo"); await asyncio.sleep(.5); ok("undo puts it back in its lane",not pid["properties"]["✅ Done"]["checkbox"] and pid["properties"]["Lane"]["select"]["name"]=="Today")
        await pg.fill("#add","Call mom"); await pg.keyboard.press("Enter"); await asyncio.sleep(.8); ok("quick add lands in Today",len(find("tasks","Call mom"))==1)
        await pg.click("[role=tab]:has-text('Save')"); await shot("04-save-empty")
        await pg.fill("#text","“We suffer more in imagination than in reality.”"); await pg.fill("[placeholder='Who said it']","Seneca"); await pg.click("[aria-label^=Favorite]"); await shot("05-save-quote")
        await pg.click("text=Save quote"); await asyncio.sleep(.8); q=find("quotes","We suffer more in imagination than in reality."); ok("quote saved with author and star",len(q)==1 and q[0]["properties"]["⭐ Favorite"]["checkbox"] and q[0]["properties"]["Author"]["rich_text"][0]["plain_text"]=="Seneca")
        await pg.click("[role=radio]:has-text('Principle')"); await pg.fill("#text","Do it now"); await pg.fill("[placeholder='What it means to me']","No waiting"); await pg.keyboard.press("Enter"); await asyncio.sleep(.8); ok("principle saved",len(find("principles","Do it now"))==1)
        await pg.click("[role=radio]:has-text('Lesson')"); await pg.fill("#text","Systems beat goals"); await pg.fill("[placeholder=Book]","Atomic Habits"); await pg.fill("[placeholder=Author]","James Clear"); await pg.fill("[placeholder=\"How I'll apply it\"]","Same time daily"); await shot("06-save-lesson"); await pg.click("text=Save lesson"); await asyncio.sleep(.8)
        ok("lesson saved, book kept for the next one",len(find("lessons","Systems beat goals"))==1 and await pg.input_value("[placeholder=Book]")=="Atomic Habits")
        await pg.click("[data-sonner-toast] button:has-text('Undo') >> nth=0"); await asyncio.sleep(.8); ok("undo removes the save",len(find("lessons","Systems beat goals"))==0)
        # offline
        S["down"]=True; await pg.click("[role=radio]:has-text('Brain dump')"); await pg.fill("#text","Podcast idea"); await pg.click("text=Save thought"); await pg.wait_for_selector("text=1 waiting to send"); ok("Notion down: kept, not lost",len(await st("outbox"))==1); await shot("07-waiting")
        S["down"]=False; await pg.click("text=Send now"); await asyncio.sleep(.8); ok("sent later, exactly once",len(find("tasks","Podcast idea"))==1 and not await st("outbox"))
        S["missing"]={"principles"}; await pg.click("[role=radio]:has-text('Principle')"); await pg.fill("#text","Own it"); await pg.keyboard.press("Control+Enter"); await pg.wait_for_selector("text=1 waiting"); ok("unconnected list: kept too",len(await st("outbox"))==1)
        await pg.click("[aria-label=Settings]"); await pg.wait_for_selector("text=To connect Principles"); ok("Settings names the list and the steps",True); await shot("08-settings")
        S["missing"]=set(); await pg.click("text=Check again"); await asyncio.sleep(.5); await pg.click("[role=tab]:has-text('Save')"); await pg.click("text=Send now"); await asyncio.sleep(.8); ok("goes through after connecting",len(find("principles","Own it"))==1)
        # right-click path (the same function the menu calls is private, so fire the real event)
        art=await ctx.new_page(); await art.goto("http://site.test:8090/"); await art.evaluate("getSelection().selectAllChildren(document.getElementById('q'))")
        await sw.evaluate("""async()=>{const [t]=await chrome.tabs.query({url:'http://site.test/*'});chrome.contextMenus.onClicked.dispatch({menuItemId:'sel:quote',selectionText:'Discipline equals freedom.',pageUrl:t.url},t)}"""); await asyncio.sleep(1.2)
        q=find("quotes","Discipline equals freedom."); ok("right-click saves with the page link",len(q)==1 and q[0]["children"][0]["paragraph"]["rich_text"][1]["text"]["link"]["url"]=="http://site.test:8090/"); ok("confirmation shows on the page",await art.locator("#level-up-toast").count()==1)
        if SHOTS: await art.set_viewport_size({"width":700,"height":300}); await art.screenshot(path=SHOTS/"09-page-toast.png")
        await sw.evaluate("chrome.omnibox.onInputEntered.dispatch('? weird idea','currentTab')"); await asyncio.sleep(.8); r=find("tasks","weird idea"); ok("address bar: ? goes to Brain dump",len(r)==1 and r[0]["properties"]["Lane"]["select"]["name"]=="Brain dump")
        # sprint
        yt=await ctx.new_page(); await yt.goto("http://www.timesink.test:8090/"); await pg.bring_to_front()
        await pg.click("[role=tab]:has-text('Focus')"); await pg.wait_for_selector("text=Pick one thing"); await pg.fill("#site","https://www.TimeSink.test/feed"); await pg.keyboard.press("Enter"); await asyncio.sleep(.5); ok("site added to the block list",await st("blocked")==["timesink.test"]); await shot("10-focus")
        await pg.click("text=Start sprint"); await pg.wait_for_selector("[role=timer]"); await asyncio.sleep(1); ok("an open blocked site is swapped for the sprint page","blocked.html#http://www.timesink.test" in yt.url,yt.url)
        s=await st("sprint"); await sw.evaluate("s=>chrome.storage.local.set({sprint:{...s,startedAt:Date.now()-10*60000,endsAt:Date.now()+15*60000}})",s); await asyncio.sleep(1.6); await shot("11-sprint")
        await art.click("#l"); await asyncio.sleep(1); ok("a link to a blocked site is blocked, address kept",art.url.endswith("blocked.html#http://www.timesink.test:8090/watch?v=1&t=2"),art.url)
        if SHOTS: await art.set_viewport_size({"width":1000,"height":700}); await asyncio.sleep(.5); await art.screenshot(path=SHOTS/"12-blocked.png")
        await pg.click("[role=tab]:has-text('Today')"); await shot("13-today-running"); ok("badge shows minutes left",(await sw.evaluate("chrome.action.getBadgeText({})")) in("15m","14m"))
        await art.click("text=End sprint and open it"); await asyncio.sleep(1.2); ok("ending early opens the site",art.url.startswith("http://www.timesink.test:8090/watch"),art.url)
        await sw.evaluate("()=>chrome.storage.local.set({sprint:{mode:'focus',startedAt:Date.now()-9000,endsAt:Date.now()+1500,task:null}})"); await asyncio.sleep(.3)
        for _ in range(45):
            if not await st("sprint"): break
            await asyncio.sleep(1)
        ok("sprint ends by itself and is counted",(await st("sessions"))["count"]==1 and not await st("sprint")); ok("blocking is lifted",await sw.evaluate("chrome.declarativeNetRequest.getSessionRules().then(r=>r.length)")==0)
        ok("sprint-done notification is up","sprint" in await sw.evaluate("new Promise(r=>chrome.notifications.getAll(r))"))
        # look: light, narrow, empty, error
        await pg.evaluate("chrome.storage.local.set({theme:'light'})"); await pg.reload(); await pg.wait_for_selector("h1"); await shot("14-light-today"); await pg.click("[role=tab]:has-text('Focus')"); await shot("15-light-focus")
        await pg.evaluate("chrome.storage.local.set({theme:'dark'})"); await pg.set_viewport_size({"width":300,"height":640}); await pg.click("[role=tab]:has-text('Today')"); await shot("16-narrow")
        for t in ("Today","Save","Focus"):
            await pg.click(f"[role=tab]:has-text('{t}')"); await asyncio.sleep(.3); ok(f"no sideways scroll at 300px: {t}",await pg.evaluate("[...document.querySelectorAll('div')].every(d=>getComputedStyle(d).overflowY!=='auto'||d.scrollWidth<=d.clientWidth)"))
        await pg.set_viewport_size({"width":380,"height":800}); S["empty"]=True; await pg.click("[role=tab]:has-text('Today')"); await pg.wait_for_selector("text=Today is clear"); await shot("17-clear")
        S["down"]=True; await pg.click("[aria-label='Refresh tasks']"); await pg.wait_for_selector("text=Notion is busy"); await shot("18-error"); ok("error offers a retry",await pg.is_visible("text=Try again"))
        ok("no errors in the console",not errs,errs)
        await ctx.close()
    print(f"\n{passed} checks passed, {len(FAILS)} failed",FAILS)
asyncio.run(main())
