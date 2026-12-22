"""Local version only, started by ../dev.sh. The droplet never runs this file."""
import os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ.update(DATA_DIR=str(ROOT / ".local"), DATABASE="dbname=bladewalker_dev", SITE_URL="http://localhost:8000")
sys.dont_write_bytecode = True
import server
from flask import redirect, request, send_from_directory
from werkzeug.security import generate_password_hash

EMAIL, PASSWORD = "editor@local.test", "local-password"

def show_mail(to, subject, text):  # nothing is really sent
    print(f"\n----- EMAIL (not sent) -----\nTo: {to}\nSubject: {subject}\n\n{text}\n----------------------------\n", flush=True)
    return True
server.send_mail = show_mail

@server.app.before_request
def one_address():  # logins only work at the address the server expects
    if request.host != "localhost:8000": return redirect("http://localhost:8000" + request.full_path.rstrip("?"))

@server.app.get("/", defaults={"path": "index.html"})
@server.app.get("/<path:path>")
def page(path):
    if path in ("desk", "admin"): return redirect("/desk/")
    if path == "submit": return redirect("/submit.html")
    if path.endswith("/"): path += "index.html"
    if path.startswith("uploads/"): return send_from_directory(ROOT / ".local" / "public", path)
    if not (ROOT / "public" / path).is_file(): return send_from_directory(ROOT / "public", "404.html"), 404
    return send_from_directory(ROOT / "public", path)

if __name__ == "__main__":
    if os.environ.get("WERKZEUG_RUN_MAIN") != "true":  # once, not on every automatic reload
        sys.argv = ["server.py", "init"]; server.main()
        db = server.connect()
        with db, db.cursor() as c:
            c.execute("""insert into editors (email, name, role, password_hash) values (%s, 'Local Editor', 'admin', %s)
                         on conflict (email) do update set password_hash=excluded.password_hash""", (EMAIL, generate_password_hash(PASSWORD, "pbkdf2")))
        db.close()
        print(f"\n  Site:      http://localhost:8000\n  Desk:      http://localhost:8000/desk/\n  Email:     {EMAIL}\n  Password:  {PASSWORD}\n\n  Emails are printed here instead of sent. Press Ctrl+C to stop.\n", flush=True)
        sys.argv = [str(ROOT / "app" / "dev.py")]
    server.app.run("127.0.0.1", 8000, debug=False, use_reloader=True, threaded=True)
