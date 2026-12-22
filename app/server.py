"""blade walker: the server app. Runs behind Caddy, which handles HTTPS and plain files.

Command line (used by the setup script, or by you if email isn't working):
  server.py init                          create tables, load starting content
  server.py admin "Full Name" EMAIL       add an admin and print a set-your-password link
"""
import datetime as dt, hashlib, json, os, re, secrets, sys, threading, unicodedata, urllib.request, uuid
from pathlib import Path

import psycopg2, psycopg2.extras
from flask import Flask, g, jsonify, make_response, request, send_file
from werkzeug.security import check_password_hash, generate_password_hash

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("DATA_DIR", "/srv/bladewalker/data"))
SITE = os.environ.get("SITE_URL", "http://localhost:8000").rstrip("/")
DSN = os.environ.get("DATABASE", "dbname=bladewalker")
MB = 1024 * 1024
WORK = {"pdf", "doc", "docx", "rtf", "txt"}
PICTURES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}
EMAIL = re.compile(r"[^\s@<>,;\"]+@[^\s@<>,;\"]+\.[^\s@<>,;\"]+")
DUMMY = generate_password_hash(secrets.token_hex(8))  # keeps login timing the same for unknown emails

app = Flask(__name__, static_folder=None)


class Stop(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


# ---------- database ----------
def connect():
    return psycopg2.connect(DSN, cursor_factory=psycopg2.extras.RealDictCursor)

def q(sql, args=()):
    if "db" not in g:
        g.db = connect()
    cur = g.db.cursor()
    cur.execute(sql, args)
    return cur

def commit():
    if "db" in g:
        g.db.commit()

@app.teardown_appcontext
def close(_):
    db = g.pop("db", None)
    if db:
        db.close()  # anything not committed is undone


# ---------- helpers ----------
def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def line(v): return " ".join(str(v if v is not None else "").split())
def ip(): return (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[-1].strip()
def body():
    b = request.get_json(silent=True)
    if not isinstance(b, dict): raise Stop(400, "That request wasn't understood.")
    return b

def limit(key, most, minutes, message):
    """Allow `most` tries per `minutes` for this key, and count this one."""
    key = digest(key)
    q("select pg_advisory_xact_lock(hashtext(%s))", (key,))
    n = q("select count(*) n from attempts where key=%s and at > now() - %s * interval '1 minute'", (key, minutes)).fetchone()["n"]
    if n >= most: raise Stop(429, message)
    q("insert into attempts (key) values (%s)", (key,)); commit()

def send_mail(to, subject, text):
    key, sender = os.environ.get("RESEND_API_KEY"), os.environ.get("MAIL_FROM")
    if not key or not sender:
        app.logger.warning("email not set up; skipped: %s", subject); return False
    msg = {"from": sender, "to": [to], "subject": subject, "text": text}
    if os.environ.get("REPLY_TO"): msg["reply_to"] = os.environ["REPLY_TO"]
    req = urllib.request.Request(os.environ.get("RESEND_URL", "https://api.resend.com") + "/emails", json.dumps(msg).encode(),
        {"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "bladewalker"})
    try:
        with urllib.request.urlopen(req, timeout=15): return True
    except Exception as e:
        app.logger.error("email failed: %s", e); return False

def password_link(run, email, hours):
    token = secrets.token_urlsafe(32)
    run("delete from password_links where email=%s or expires_at < now()", (email,))
    run("insert into password_links values (%s,%s, now() + %s * interval '1 hour')", (digest(token), email, hours))
    return f"{SITE}/desk/#set={token}"

def me():
    row = q("""select e.email, e.name, e.role from sessions s join editors e using (email)
               where s.token_hash=%s and s.expires_at > now()""", (digest(request.cookies.get("desk", "")),)).fetchone()
    if not row: raise Stop(401, "Please log in again.")
    return row

def admin():
    m = me()
    if m["role"] != "admin": raise Stop(403, "Only admins can do that.")
    return m

def log_in(email):
    token = secrets.token_urlsafe(32)
    q("delete from sessions where expires_at < now()"); q("delete from attempts where at < now() - interval '2 days'")
    q("insert into sessions values (%s,%s, now() + interval '14 days')", (digest(token), email)); commit()
    r = make_response(jsonify(ok=True))
    r.set_cookie("desk", token, max_age=14 * 86400, httponly=True, samesite="Strict", secure=SITE.startswith("https"), path="/api")
    return r


# ---------- every request ----------
@app.before_request
def guard():
    if request.method in ("GET", "HEAD"): return
    # Browsers always say where a write comes from. Refuse anything started by another website.
    if request.headers.get("Origin") not in (None, SITE): raise Stop(403, "That request came from another site.")
    if request.headers.get("Transfer-Encoding"): raise Stop(411, "That request was missing its size.")
    size = request.content_length or 0
    if size > {"/api/submit": 20.5, "/api/upload": 51}.get(request.path, 2) * MB: raise Stop(413, "That file is too big.")

@app.after_request
def headers(r):
    r.headers["Cache-Control"] = "no-store" if request.path.startswith("/api/") else "no-cache"
    r.headers["X-Content-Type-Options"] = "nosniff"
    return r

@app.errorhandler(Stop)
def stopped(e): return jsonify(error=e.message), e.status

@app.errorhandler(Exception)
def failed(e):
    code = getattr(e, "code", 500)
    if isinstance(code, int) and 400 <= code < 500: return jsonify(error="That page or action doesn't exist."), code
    app.logger.exception("unexpected error")
    return jsonify(error="Something went wrong on our side. Please try again."), 500

@app.get("/api/health")
def health():
    q("select 1"); return jsonify(ok=True)


# ---------- the public website ----------
def latest(key): return q("select id, data from content where key=%s order by id desc limit 1", (key,)).fetchone()

@app.get("/content/<any(site,issues):key>.json")
def content(key): return jsonify(latest(key)["data"])

# ---------- looking for AI markers in submitted images ----------
# These are clues for editors, never a verdict: finding nothing doesn't mean an image is human-made,
# and nothing here accepts or declines anything.
def picture_type(data):
    for magic, ext in ((b"\xff\xd8\xff", "jpg"), (b"\x89PNG\r\n\x1a\n", "png"), (b"GIF8", "gif")):
        if data.startswith(magic): return ext
    return "webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None

def check_markers(data):
    """Labels stored inside the file itself: Content Credentials (C2PA), IPTC labels, and settings left by image generators."""
    found, low = [], data.lower()
    signed = b"c2pa\x00\x11\x00\x10\x80\x00\x00\xaa\x00\x38\x9b\x71" in data
    where = "Its Content Credentials say" if signed else "A label in the file says"
    edited = low.count(b"compositewithtrainedalgorithmicmedia")
    if low.count(b"trainedalgorithmicmedia") > edited: found.append(where + " it was made with AI.")
    elif edited: found.append(where + " it was edited with AI.")
    if b"parameters\x00" in data and b"Sampler:" in data and b"Steps:" in data: found.append("It contains Stable Diffusion settings.")
    if b'"class_type"' in data and b"KSampler" in data: found.append("It contains a ComfyUI workflow.")
    if re.search(rb"Midjourney|--v \d+(\.\d)? .{0,200}Job ID:", data, re.S): found.append("It mentions Midjourney.")
    return {"found": found, "signed": signed, "synthid": None}

def check_openai(data, ext):
    """Ask OpenAI whether the image carries its SynthID watermark or credentials. The writer's name isn't sent."""
    key, mark = os.environ.get("OPENAI_API_KEY"), secrets.token_hex(16)
    head = f'--{mark}\r\nContent-Disposition: form-data; name="file"; filename="image.{ext}"\r\nContent-Type: {PICTURES[ext]}\r\n\r\n'
    req = urllib.request.Request(os.environ.get("OPENAI_URL", "https://api.openai.com") + "/v1/content_provenance_checks",
        head.encode() + data + f"\r\n--{mark}--\r\n".encode(),
        {"Authorization": "Bearer " + key, "Content-Type": "multipart/form-data; boundary=" + mark, "User-Agent": "bladewalker"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return {x["type"]: x["outcome"] == "detected" for x in json.load(r)["results"]}

def full_check(data, ext):
    out = check_markers(data)
    if os.environ.get("OPENAI_API_KEY"):
        try:
            r = check_openai(data, ext); out["synthid"] = "found" if r.get("synthid") else "none"
            if r.get("synthid"): out["found"].append("It has a SynthID watermark from ChatGPT or another OpenAI tool.")
            elif r.get("c2pa"): out["found"].append("OpenAI confirms it came from one of its tools.")
        except Exception as e:
            app.logger.error("OpenAI check failed: %s", e); out["synthid"] = "failed"
    return out

def check_later(sid, ext):  # runs after the writer already has their answer
    with app.app_context():
        try:
            out = full_check((DATA / "manuscripts" / f"{sid}.{ext}").read_bytes(), ext)
            q("update submissions set ai_check=%s where id=%s", (json.dumps(out), sid)); commit()
        except Exception: app.logger.exception("image check failed")

@app.post("/api/submissions/<uuid:sid>/check")
def check_again(sid):
    m = me(); limit("check:" + m["email"], 30, 60, "That's a lot of checks. Please wait an hour.")
    r = q("select file_ext from submissions where id=%s", (str(sid),)).fetchone(); commit()
    if not r or r["file_ext"] not in PICTURES: raise Stop(400, "Only images can be checked.")
    out = full_check((DATA / "manuscripts" / f"{sid}.{r['file_ext']}").read_bytes(), r["file_ext"])
    q("update submissions set ai_check=%s where id=%s", (json.dumps(out), str(sid))); commit()
    return jsonify(ok=True)

@app.post("/api/submit")
def submit():
    f, file = request.form, request.files.get("file")
    if line(f.get("website")): return jsonify(ok=True)  # hidden box: only bots fill it in
    if not (latest("site")["data"].get("submissions") or {}).get("open"): raise Stop(403, "Submissions are closed right now.")
    name, email, title = line(f.get("name")), line(f.get("email")).lower(), line(f.get("title"))
    genre, note = f.get("genre", ""), f.get("cover_note", "").strip().replace("\x00", "")
    if not 1 <= len(name) <= 120: raise Stop(400, "Please enter your name (up to 120 characters).")
    if not EMAIL.fullmatch(email) or len(email) > 254: raise Stop(400, "Please check your email address.")
    if not 1 <= len(title) <= 200: raise Stop(400, "Please enter a title (up to 200 characters).")
    if genre not in ("poetry", "fiction", "essay", "hybrid", "art"): raise Stop(400, "Please choose a category.")
    if f.get("own_work") != "yes": raise Stop(400, "Please confirm that this is your own work and wasn't made with AI.")
    if len(note) > 3500: raise Stop(400, "Please keep the cover note under 3,000 characters.")
    data = file.read() if file else b""
    if not data: raise Stop(400, "Please attach your work.")
    ext = picture_type(data) or (file.filename or "").lower().rpartition(".")[2]  # pictures go by their contents, not their name
    if ext not in WORK and not picture_type(data): raise Stop(400, "Please attach a JPG, PNG, WebP or GIF image, or a PDF, Word, RTF or text file.")
    if len(data) > (20 if ext in PICTURES else 10) * MB: raise Stop(413, "That file is too big. The limit is 20 MB for images and 10 MB for documents.")
    busy = "That's a lot of submissions in a short time. Please try again tomorrow."
    limit("submit-ip:" + ip(), 5, 60, busy); limit("submit-mail:" + email, 5, 1440, busy)
    sid = str(uuid.uuid4())
    path = DATA / "manuscripts" / f"{sid}.{ext}"
    path.write_bytes(data)
    try:
        q("insert into submissions (id,name,email,title,genre,cover_note,file_ext,file_name,ai_check) values (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
          (sid, name.replace("\x00", ""), email, title.replace("\x00", ""), genre, note, ext, line(file.filename).replace("\x00", "")[-150:],
           json.dumps(check_markers(data)) if ext in PICTURES else None)); commit()
    except Exception:
        path.unlink(missing_ok=True); raise
    if ext in PICTURES and os.environ.get("OPENAI_API_KEY"): threading.Thread(target=check_later, args=(sid, ext)).start()
    sent = send_mail(email, f'We received "{title}"', f"""Hi {name},

Thank you for sending "{title}" to blade walker. It arrived safely and our editors will read it.

We'll email you at this address when we have a decision. If you need to withdraw your piece in the meantime, reply to this email.

The editors
blade walker""")
    if sent: q("update submissions set received_email_at=now() where id=%s", (sid,)); commit()
    return jsonify(ok=True, emailed=sent)


# ---------- logging in ----------
@app.post("/api/login")
def login():
    b = body(); email, pw = line(b.get("email")).lower(), str(b.get("password", ""))[:500]
    wait = "Too many tries. Please wait 15 minutes."
    limit("login-ip:" + ip(), 30, 15, wait); limit("login:" + email + ip(), 8, 15, wait)
    row = q("select password_hash from editors where email=%s", (email,)).fetchone()
    good = check_password_hash((row and row["password_hash"]) or DUMMY, pw)
    if not (good and row and row["password_hash"]): raise Stop(401, "That email and password don't match.")
    return log_in(email)

@app.post("/api/logout")
def logout():
    q("delete from sessions where token_hash=%s", (digest(request.cookies.get("desk", "")),)); commit()
    r = make_response(jsonify(ok=True)); r.delete_cookie("desk", path="/api"); return r

@app.post("/api/forgot")
def forgot():
    email = line(body().get("email")).lower(); wait = "Too many tries. Please try again in an hour."
    limit("forgot-ip:" + ip(), 10, 60, wait); limit("forgot:" + email, 3, 60, wait)
    if q("select 1 from editors where email=%s", (email,)).fetchone():
        url = password_link(q, email, 1); commit()
        send_mail(email, "Choose a new blade walker password", f"Someone asked to reset your password for the blade walker editors' desk.\n\nChoose a new one here within an hour:\n{url}\n\nIf this wasn't you, you can ignore this email. Your password hasn't changed.")
    return jsonify(ok=True)

@app.post("/api/set-password")
def set_password():
    b = body(); pw = str(b.get("password", ""))
    limit("set-ip:" + ip(), 20, 15, "Too many tries. Please wait 15 minutes.")
    if not 10 <= len(pw) <= 200: raise Stop(400, "Use at least 10 characters.")
    row = q("delete from password_links where token_hash=%s and expires_at > now() returning email", (digest(str(b.get("token", ""))),)).fetchone()
    if not row: raise Stop(400, "That link has expired or was already used. Ask for a new one.")
    q("update editors set password_hash=%s where email=%s", (generate_password_hash(pw), row["email"]))
    q("delete from sessions where email=%s", (row["email"],))  # a new password logs out every other device
    return log_in(row["email"])

@app.get("/api/me")
def who():
    m = me(); return jsonify(me=m, team=q("select email, name, role, password_hash is not null as joined from editors order by name").fetchall())


# ---------- reviewing ----------
COLS = """s.id, s.created_at, s.name, s.email, s.title, s.genre, s.cover_note, s.file_name, s.file_ext, s.ai_check, s.status, s.decided_at, s.decided_by, s.decision_email_at,
  coalesce((select json_agg(json_build_object('editor_email', v.editor_email, 'vote', v.vote) order by v.editor_email) from votes v where v.submission_id=s.id), '[]') votes"""

def rows(cur):
    out = cur.fetchall()
    for r in out:
        for k, v in r.items():
            if isinstance(v, dt.datetime): r[k] = v.isoformat()
    return out

@app.get("/api/submissions")
def listing():
    me(); a = request.args
    where, args = ["s.status=%s"], [a.get("status", "new")]
    if a.get("genre"): where.append("s.genre=%s"); args.append(a["genre"])
    if a.get("q"):
        like = "%" + re.sub(r"([\\%_])", r"\\\1", a["q"]) + "%"; where.append("(s.title ilike %s or s.name ilike %s)"); args += [like, like]
    order = "asc" if args[0] in ("new", "in_review") else "desc"
    return jsonify(rows(q(f"select {COLS} from submissions s where {' and '.join(where)} order by s.created_at {order}, s.id limit 100 offset %s", args + [max(0, a.get("offset", 0, int))])))

@app.get("/api/submissions/<uuid:sid>/notes")
def notes(sid):
    me(); return jsonify(rows(q("select id, editor_email, body, created_at from notes where submission_id=%s order by id", (str(sid),))))

@app.get("/api/submissions/<uuid:sid>/file")
def manuscript(sid):
    me(); r = q("select file_ext, file_name from submissions where id=%s", (str(sid),)).fetchone()
    if not r: raise Stop(404, "That submission is gone.")
    if "view" in request.args and r["file_ext"] in PICTURES:
        return send_file(DATA / "manuscripts" / f"{sid}.{r['file_ext']}", mimetype=PICTURES[r["file_ext"]])
    return send_file(DATA / "manuscripts" / f"{sid}.{r['file_ext']}", mimetype="application/octet-stream", as_attachment=True, download_name=r["file_name"])

@app.post("/api/submissions/<uuid:sid>/<any(status,vote,notes,decide):what>")
def review(sid, what):
    m, b, sid = me(), body(), str(sid)
    if what == "status":
        if b.get("status") not in ("new", "in_review"): raise Stop(400, "Choose New or In review.")
        if not q("update submissions set status=%s where id=%s and status in ('new','in_review')", (b["status"], sid)).rowcount:
            raise Stop(409, "This piece already has a decision. Refresh to see it.")
    elif not q("select 1 from submissions where id=%s", (sid,)).fetchone(): raise Stop(404, "That submission is gone.")
    if what == "vote":
        if b.get("vote") in ("yes", "maybe", "no"):
            q("insert into votes values (%s,%s,%s) on conflict (submission_id, editor_email) do update set vote=excluded.vote", (sid, m["email"], b["vote"]))
        else: q("delete from votes where submission_id=%s and editor_email=%s", (sid, m["email"]))
    if what == "notes":
        text = str(b.get("body", "")).strip().replace("\x00", "")
        if not 1 <= len(text) <= 4000: raise Stop(400, "Write a note first (up to 4,000 characters).")
        q("insert into notes (submission_id, editor_email, body) values (%s,%s,%s)", (sid, m["email"], text))
    if what == "decide": return decide(m, sid, b)
    commit(); return jsonify(ok=True)

def decide(m, sid, b):
    status, text = b.get("status"), str(b.get("message", "")).strip()
    if status not in ("accepted", "declined"): raise Stop(400, "Choose accept or decline.")
    if not 1 <= len(text) <= 10000: raise Stop(400, "The email to the writer can't be empty.")
    # Only an undecided piece can be decided, so two editors can't both send a decision.
    r = q("""update submissions set status=%s, decided_at=now(), decided_by=%s where id=%s and status in ('new','in_review')
             returning email, title""", (status, m["email"], sid)).fetchone(); commit()
    # Already decided: the only thing allowed is sending an email that failed the first time.
    r = r or q("select email, title from submissions where id=%s and status=%s and decision_email_at is null", (sid, status)).fetchone()
    if not r: raise Stop(409, "This piece already has a decision. Refresh to see it.")
    sent = send_mail(r["email"], f'Your submission to blade walker: "{r["title"]}"', text)
    if sent: q("update submissions set decision_email_at=now() where id=%s", (sid,)); commit()
    return jsonify(ok=True, emailed=sent)

@app.delete("/api/notes/<int:nid>")
def drop_note(nid):
    q("delete from notes where id=%s and editor_email=%s", (nid, me()["email"])); commit(); return jsonify(ok=True)

@app.delete("/api/submissions/<uuid:sid>")
def drop_submission(sid):
    admin(); r = q("delete from submissions where id=%s returning file_ext", (str(sid),)).fetchone(); commit()
    if r: (DATA / "manuscripts" / f"{sid}.{r['file_ext']}").unlink(missing_ok=True)
    return jsonify(ok=True)


# ---------- team ----------
@app.post("/api/team")
def invite():
    m, b = admin(), body()
    email, name, role = line(b.get("email")).lower(), line(b.get("name")), "admin" if b.get("role") == "admin" else "editor"
    if not EMAIL.fullmatch(email) or not 1 <= len(name) <= 80: raise Stop(400, "Enter a name and a valid email.")
    if email == m["email"]: raise Stop(400, "You can't change your own access.")
    r = q("""insert into editors (email,name,role) values (%s,%s,%s) on conflict (email) do update set name=excluded.name, role=excluded.role
             returning password_hash is not null as joined""", (email, name, role)).fetchone()
    if r["joined"]: commit(); return jsonify(ok=True, existing=True)
    url = password_link(q, email, 24 * 7); commit()
    sent = send_mail(email, "You're invited to the blade walker editors' desk", f"Hi {name},\n\n{m['name']} added you as an editor at blade walker. The editors' desk is where we read submissions and update the website.\n\nChoose your password here within a week:\n{url}\n\nAfter that, log in any time at {SITE}/desk/")
    return jsonify(ok=True, invited=sent, link=None if sent else url)

@app.delete("/api/team/<path:email>")
def remove(email):
    if email.lower() == admin()["email"]: raise Stop(400, "You can't remove yourself.")
    q("delete from editors where email=%s", (email.lower(),)); commit(); return jsonify(ok=True)


# ---------- editing the website ----------
def text(v, most=5000): return str(v if v is not None else "").replace("\x00", "")[:most]
def link(v):
    v = text(v, 500).strip(); return v if re.fullmatch(r"https://\S+|uploads/[\w.-]+", v) else ""
def items(v): return [x for x in (v if isinstance(v, list) else []) if isinstance(x, dict)][:300]
def part(d, k): return d.get(k) if isinstance(d.get(k), dict) else {}

def clean(key, d):
    """Keep only known fields, so nothing unexpected reaches the public site."""
    d = d if isinstance(d, dict) else {}
    if key == "site":
        mi, su = part(d, "mission"), part(d, "submissions")
        return {"slides": [{"image": link(s.get("image")), "alt": text(s.get("alt"), 300), "title": text(s.get("title"), 200), "text": text(s.get("text"), 500)} for s in items(d.get("slides"))],
            "mission": {"lead": text(mi.get("lead")), "body": text(mi.get("body"), 20000)},
            "staff": [{"name": text(p.get("name"), 120), "role": text(p.get("role"), 120), "photo": link(p.get("photo")), "bio": text(p.get("bio"))} for p in items(d.get("staff"))],
            "submissions": {"open": su.get("open") is True, "guidelines": text(su.get("guidelines"), 20000), "closed_message": text(su.get("closed_message"), 500)}}
    out = []
    for i in items(d.get("issues")):
        try: num = max(0, int(float(i.get("number") or 0)))
        except (ValueError, OverflowError): num = 0
        it = {"title": text(i.get("title"), 200).strip(), "number": num, "date": text(i.get("date"), 10), "description": text(i.get("description")),
              "pdf": link(i.get("pdf")), "pdf_url": link(i.get("pdf_url")), "cover": link(i.get("cover"))}
        if not it["title"] or not re.fullmatch(r"\d{4}-\d\d-\d\d", it["date"]) or not (it["pdf"] or it["pdf_url"]):
            raise Stop(400, "Each issue needs a title, a release date and a PDF.")
        out.append(it)
    return {"issues": out}

def both(): return {k: {"sha": (r := latest(k))["id"], "data": r["data"]} for k in ("site", "issues")}

@app.get("/api/site")
def site_get(): me(); return jsonify(both())

@app.post("/api/site")
def site_publish():
    m, files = me(), part(body(), "files")
    q("select pg_advisory_xact_lock(7)")  # one publish at a time
    for key in ("site", "issues"):
        f = files.get(key)
        if not isinstance(f, dict): continue
        if latest(key)["id"] != f.get("base"):
            raise Stop(409, "Someone else published changes while you were editing. Copy anything you want to keep, then discard your changes to load theirs.")
        q("insert into content (key, data, saved_by) values (%s,%s,%s)", (key, json.dumps(clean(key, f.get("data"))), m["email"]))
    out = both(); commit(); return jsonify(out)

@app.post("/api/upload")
def upload():
    me(); f = request.files.get("file"); data = f.read() if f else b""
    ext = picture_type(data)
    if not ext and b"%PDF-" in data[:1024]: ext = "pdf"
    if not ext or (request.form.get("type") == "pdf") != (ext == "pdf"):
        raise Stop(400, "Please choose a PDF." if request.form.get("type") == "pdf" else "Please choose a JPG, PNG, WebP or GIF image.")
    if len(data) > 50 * MB: raise Stop(413, "That file is over 50 MB.")
    base = unicodedata.normalize("NFKD", (f.filename or "").rpartition(".")[0]).encode("ascii", "ignore").decode().lower()
    name = f"{re.sub(r'[^a-z0-9]+', '-', base).strip('-')[:50] or 'file'}-{hashlib.sha256(data).hexdigest()[:8]}.{ext}"
    path = DATA / "public" / "uploads" / name; tmp = path.with_suffix(".part-" + secrets.token_hex(4))
    tmp.write_bytes(data); tmp.chmod(0o644); tmp.replace(path)
    return jsonify(path="uploads/" + name)


# ---------- command line ----------
NEW_WORDING = [
    ("blade walker is a digital literary magazine for poetry, fiction, essays and the forms", "blade walker is a digital literary magazine for poetry, fiction, essays, visual art and the forms"),
    ("Poetry, fiction, essays, hybrid work. Strange is welcome.", "Poetry, fiction, essays, hybrid work and visual art. Strange is welcome."),
    ("Send us poetry, fiction, essays and hybrid work. There's no fee", "Send us poetry, fiction, essays, hybrid work and visual art. There's no fee"),
    ("Prose: one piece, up to 5,000 words.\n", "Prose: one piece, up to 5,000 words. Visual art: one image (JPG, PNG, WebP or GIF, up to 20 MB). Photography, collage, illustration, comics and digital work are all welcome.\n"),
    ("you don't need an account.\n\nPoetry:", "you don't need an account.\n\nWe don't accept AI-made work, in any category.\n\nPoetry:"),
]

def main():
    db = connect(); cur = db.cursor(); run = lambda s, a=(): (cur.execute(s, a), cur)[1]
    if sys.argv[1:] == ["init"]:
        for d in ("manuscripts", "public/uploads"): (DATA / d).mkdir(parents=True, exist_ok=True)
        run("select pg_advisory_xact_lock(8)"); run((HERE / "schema.sql").read_text())
        for key in ("site", "issues"):
            if not run("select 1 from content where key=%s", (key,)).fetchone():
                run("insert into content (key, data) values (%s,%s)", (key, json.dumps(clean(key, json.loads((HERE / "seed" / f"{key}.json").read_text())))))
        # The old city pictures are gone. Slides still using one go back to the default pattern.
        data = run("select data from content where key='site' order by id desc limit 1").fetchone()["data"]
        old = [s for s in data["slides"] if s["image"].startswith("art/")]
        for s in old: s["image"] = s["alt"] = ""
        # Starting text that nobody has edited gets the version that mentions visual art.
        before = json.dumps(data)
        for a, b in NEW_WORDING:
            data["mission"]["body"] = data["mission"]["body"].replace(a, b)
            data["submissions"]["guidelines"] = data["submissions"]["guidelines"].replace(a, b)
            for s in data["slides"]: s["text"] = s["text"].replace(a, b)
        if old or json.dumps(data) != before: run("insert into content (key, data) values ('site',%s)", (json.dumps(data),))
    elif len(sys.argv) == 4 and sys.argv[1] == "admin" and EMAIL.fullmatch(sys.argv[3]):
        email = sys.argv[3].lower()
        run("insert into editors (email,name,role) values (%s,%s,'admin') on conflict (email) do update set role='admin', name=excluded.name", (email, line(sys.argv[2])))
        print(password_link(run, email, 24))
    else: sys.exit(__doc__)
    db.commit(); db.close()

if __name__ == "__main__": main()
