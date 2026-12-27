#!/usr/bin/python3 -I
"""Reads and changes Claude Code's configuration for the "My Claude" app.

  claude.py read   writes ~/.claude/my-ai/state.json
  claude.py save   {"ops": [...], "labels": [...]} on stdin
  claude.py undo   {"id": "..."} on stdin

Every save copies the files it changes to ~/.claude/backups/my-ai/<id>/
first. A save either succeeds whole or leaves everything as it was. Secrets are
masked, and a text that holds one can't be edited from the app.
"""
import fcntl, glob, hashlib, json, os, re, subprocess, sys, tempfile, time

V = 1
H = os.path.expanduser("~")
CL, SK = H + "/.claude", H + "/skills"
SETTINGS, APPROVALS = CL + "/settings.json", SK + "/approvals.json"
HIDDEN, SYNC = SK + "/bin/.hidden.json", SK + "/bin/skill-sync.py"
DIR, BACK = CL + "/my-ai", CL + "/backups/my-ai"
DESK = H + "/Library/Application Support/Claude"
GROUPS = ("core", "scoped", "workshop", "lab")
KINDS = ("allow", "ask", "deny")
LEVELS = ("low", "medium", "high", "xhigh")
MODELS = ("claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2")
KEYS = {"model": "model", "style": "outputStyle", "effort": "effortLevel"}
MAX = 200_000
SECRET = re.compile(
    r"sk-[A-Za-z0-9_-]{12,}|gh[a-z]_[A-Za-z0-9]{12,}|github_pat_\w+|xox[a-z]-[\w-]+|AKIA[A-Z0-9]{12,}|AIza[\w-]{20,}"
    r"|eyJ[\w-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:19|20)?\d{6}[-+]\d{4}\b"
    r"|(?i:bearer)\s+[\w.~+/-]{12,}|://[^\s/:@]+:[^\s/@]+@"
    r"|(?i:token|secret|password|passwd|api_?key)[\"']?\s*[=:]\s*[\"']?(?![<$\{*])(?=\S*\d)[^\s\"']{8,}"
    r"|\b(?=[\w-]*[a-z])(?=[\w-]*[A-Z])(?=[\w-]*\d)(?=[\w-]*\d[\w-]*\d)[\w]{32,}\b|\b[a-f0-9]{40,}\b")


class Stop(Exception):
    """An error that is shown to the user as it is."""


def sha(b):
    return hashlib.sha256(b).hexdigest()


def tilde(p):
    return "~" + p[len(H):] if p.startswith(H + "/") else p


def raw(p):
    try:
        with open(p, "rb") as f:
            return f.read()
    except (FileNotFoundError, NotADirectoryError):
        return None


def js(p):
    b = raw(p)
    if b is None or not b.strip():
        return {}
    try:
        d = json.loads(b)
    except ValueError:
        raise Stop(f"{tilde(p)} is not valid JSON. Fix the file first.")
    if not isinstance(d, dict):
        raise Stop(f"{tilde(p)} has unexpected content.")
    return d


def mask(s):
    return f"Hidden rule with a key ({sha(s.encode())[:8]})" if SECRET.search(s) else s


def text(p):
    b = raw(p) or b""
    t = b.decode("utf-8", "replace")
    why = "This text contains something that looks like a key. Change it in your editor." if SECRET.search(t) else \
        "This file is too big for the app. Change it in your editor." if len(b) > MAX else \
        "This file has a text encoding the app cannot change." if t.encode() != b else ""
    return {"path": tilde(p), "body": SECRET.sub("•••hidden•••", t)[:MAX], "sha": sha(b), "ro": why,
            "kb": round(len(b) / 1024, 1)}


def skill(folder):
    d = text(folder + "/SKILL.md")
    m = re.match(r"(?s)---\r?\n(.*?)\r?\n---", d["body"])
    x = re.search(r"(?ms)^description:\s*(?:[>|][-+]?\s*\n)?(.*?)(?=^\w[\w-]*:|\Z)", m[1]) if m else None
    d["desc"] = re.sub(r"\s+", " ", x[1]).strip().strip("\"'") if x else ""
    d["name"] = os.path.basename(folder)
    return d


def skill_dirs():
    out = {}
    for g in GROUPS:
        for p in sorted(glob.glob(f"{SK}/{g}/*/*")):
            if os.path.isfile(p + "/SKILL.md"):
                out[os.path.basename(p)] = (g, p.split("/")[-2], p)
    return out


def cats():
    return sorted({os.path.basename(p) for g in GROUPS for p in glob.glob(f"{SK}/{g}/*") if os.path.isdir(p)})


def rules(s):
    p = s.get("permissions") or {}
    return {k: [mask(x) for x in p.get(k) or [] if isinstance(x, str)] for k in KINDS}


def hooks(s):
    out = []
    for ev, gs in (s.get("hooks") or {}).items():
        for g in gs or []:
            for h in g.get("hooks") or []:
                c = str(h.get("command") or h.get("type") or "")
                out.append({"ev": ev, "match": g.get("matcher") or "", "cmd": os.path.basename(c.split()[0]) if c else ""})
    return out


def denied(s):
    return {e.get("serverName") for e in s.get("deniedMcpServers") or [] if isinstance(e, dict)} - {None}


def projects(conf):
    seen, out = set(), {}
    paths = set(conf.get("projects") or {})
    selected = os.environ.get("MY_AI_SELECTED_PROJECT", "")
    selected_real = os.path.realpath(selected) if os.path.isabs(selected) else ""
    if os.path.isabs(selected):
        paths.add(selected)
    for p in sorted(paths, key=lambda p: os.path.basename(p).lower()):
        r = os.path.realpath(p)
        if r in seen or not os.path.isdir(r) or (r != selected_real and not os.path.exists(r + "/.git")):
            continue
        seen.add(r)
        n = os.path.basename(r)
        if n in out or n == "Alla projekt":
            n = os.path.basename(os.path.dirname(r)) + "/" + n
        out[n] = (r, p)
    return out


def instructions(root):
    """CLAUDE.md and the files inside the project that it points to."""
    out = []
    for n in ("CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"):
        p = f"{root}/{n}"
        if not os.path.isfile(p):
            continue
        out.append(p)
        if os.path.getsize(p) < 2000:
            for m in re.findall(r"(?m)^@([\w./-]+\.md)\s*$", (raw(p) or b"").decode("utf-8", "replace")):
                q = os.path.normpath(os.path.join(os.path.dirname(p), m))
                if q.startswith(root + "/") and os.path.isfile(q):
                    out.append(q)
    done, uniq = set(), []
    for p in out:
        r = os.path.realpath(p)
        if r not in done:
            done.add(r)
            uniq.append(p)
    return uniq


def styles():
    out = []
    for p in sorted(glob.glob(CL + "/output-styles/*.md")):
        m = re.search(r"(?m)^name:\s*[\"']?(.+?)[\"']?\s*$", (raw(p) or b"").decode("utf-8", "replace")[:2000])
        out.append(m[1] if m else os.path.basename(p)[:-3])
    return ["Proactive", "Concise", "Explanatory", "Learning"] + out


def jobs(projs):
    out = []
    for f in glob.glob(DESK + "/claude-code-sessions/*/*/scheduled-tasks.json"):
        for t in js(f).get("scheduledTasks") or []:
            p = str(t.get("filePath") or "")
            if not os.path.isfile(p) or not os.path.realpath(p).startswith(os.path.realpath(CL + "/scheduled-tasks") + "/"):
                continue
            d = skill(os.path.dirname(p))
            cwd = os.path.realpath(t.get("cwd") or "/")
            d.update(id=str(t.get("id")), title=str(t.get("title") or t.get("id")), on=bool(t.get("enabled")),
                     cron=t.get("cronExpression") or "", at=t.get("fireAt") or 0, last=t.get("lastRunAt") or "",
                     project=next((n for n, (r, _) in projs.items() if (cwd + "/").startswith(r + "/")), ""))
            out.append(d)
    return out


def backups():
    out = []
    for p in sorted(glob.glob(BACK + "/*/manifest.json"), reverse=True):
        m = js(p)
        if not m.get("undone"):
            out.append({"id": os.path.basename(os.path.dirname(p)), "time": m["time"], "labels": m["labels"]})
            break
    return out


def collect():
    s, conf = js(SETTINGS), js(H + "/.claude.json")
    projs, problems = projects(conf), []
    D = {"v": V, "cats": cats(), "problems": problems, "skills": [], "projects": [], "styles": styles(),
         "last": (backups() or [None])[0]}
    ap = js(APPROVALS)
    for n, (g, c, p) in skill_dirs().items():
        D["skills"].append(dict(skill(p), group=g, cat=c, managed=True,
                                ok=[k for k, (r, _) in projs.items() if r in ap.get(n, [])]))
    known_names = {s["name"] for s in D["skills"]}
    for p in sorted(glob.glob(CL + "/skills/*/SKILL.md")):
        if os.path.basename(os.path.dirname(p)) in known_names:
            continue
        D["skills"].append(dict(skill(os.path.dirname(p)), group="core", cat="code", managed=False, ok=[]))
        if "code" not in D["cats"]:
            D["cats"].append("code")
    ms = s.get("modelSettings") or {}
    off = denied(s)
    D["global"] = {
        "model": s.get("model") or "", "style": s.get("outputStyle") or "",
        "effort": {m: (ms.get(m) or {}).get("effortLevel") or "" for m in
                   list(MODELS) + sorted(m for m in ms if m not in MODELS and (ms[m] or {}).get("effortLevel"))},
        "rules": rules(s), "hooks": hooks(s), "docs": [text(CL + "/CLAUDE.md")],
        "mcp": [{"name": n, "on": n not in off} for n in sorted(conf.get("mcpServers") or {})]}
    try:
        D["global"]["desktopMcp"] = sorted(js(DESK + "/claude_desktop_config.json").get("mcpServers") or {})
    except Stop as e:
        D["global"]["desktopMcp"] = []
        problems.append(str(e))
    for n, (r, key) in projs.items():
        try:
            a, b = js(r + "/.claude/settings.json"), js(r + "/.claude/settings.local.json")
            mj = js(r + "/.mcp.json").get("mcpServers") or {}
        except Stop as e:
            problems.append(str(e))
            continue
        own = ((conf.get("projects") or {}).get(key) or {})
        no = denied(a) | denied(b)
        noj = no | set(a.get("disabledMcpjsonServers") or []) | set(b.get("disabledMcpjsonServers") or [])
        ra, rb = rules(a), rules(b)
        D["projects"].append({
            "name": n, "path": tilde(r),
            "local": {k: b.get(v) or "" for k, v in KEYS.items()}, "shared": {k: a.get(v) or "" for k, v in KEYS.items()},
            "rules": {k: list(dict.fromkeys(ra[k] + rb[k])) for k in KINDS}, "hooks": hooks(a) + hooks(b),
            "mcp": [{"name": m, "on": m not in noj} for m in sorted(mj)] +
                   [{"name": m, "on": m not in no} for m in sorted(own.get("mcpServers") or {}) if m not in mj],
            "off": sorted(no), "docs": [text(p) for p in instructions(r)],
            "skills": [skill(p) for p in sorted(glob.glob(r + "/.claude/skills/*")) if os.path.isfile(p + "/SKILL.md")]})
    try:
        D["jobs"] = jobs(projs)
    except Stop as e:
        D["jobs"] = []
        problems.append(str(e))
    return D


def texts(D):
    ds = D["skills"] + D["global"]["docs"] + D["jobs"]
    for p in D["projects"]:
        ds = ds + p["docs"] + p["skills"]
    return {d["path"]: d for d in ds}


def put(p, b, mode=0o600):
    """Replaces a file in one step, through a link if there is one."""
    p = os.path.realpath(p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.exists(p):
        mode = os.stat(p).st_mode & 0o777
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(p), prefix=".my-ai-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(b)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, p)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def sync():
    r = subprocess.run(["/usr/bin/python3", "-I", SYNC], capture_output=True, text=True, env=dict(os.environ, HOME=H))
    if r.returncode:
        raise Stop("skill-sync.py failed: " + (r.stderr or r.stdout).strip()[-300:])


class Change:
    def __init__(self):
        self.before, self.moves, self.links = {}, [], []

    def keep(self, p):
        self.before.setdefault(os.path.realpath(p), raw(p))

    def write(self, p, b, mode=0o644):
        self.keep(p)
        put(p, b, mode)

    def json(self, p, fn):
        d = js(p)
        was = json.dumps(d)
        fn(d)
        if json.dumps(d) != was:
            self.write(p, (json.dumps(d, indent=2, ensure_ascii=False) + "\n").encode())

    def move(self, a, b):
        if os.path.lexists(b):
            raise Stop(f"{tilde(b)} already exists.")
        os.makedirs(os.path.dirname(b), exist_ok=True)
        if os.path.islink(a) and not os.path.isabs(os.readlink(a)):
            raise Stop(f"{tilde(a)} is a relative link and cannot be moved from here.")
        os.rename(a, b)
        self.moves.append([a, b])
        base = H + "/.agents/skills"
        for n in os.listdir(base) if os.path.isdir(base) else []:
            l = f"{base}/{n}"
            if os.path.islink(l) and os.readlink(l) == a:
                relink(l, b)
                self.links.append([l, a, b])

    def rollback(self):
        for l, a, _ in self.links:
            relink(l, a)
        for a, b in reversed(self.moves):
            os.rename(b, a)
        for p, b in self.before.items():
            if b is None:
                if os.path.exists(p):
                    os.unlink(p)
            elif raw(p) != b:
                put(p, b)
        if self.moves:
            sync()


def relink(l, to):
    tmp = l + ".my-ai"
    os.symlink(to, tmp)
    os.replace(tmp, l)


def drop(d, k):
    if k in d and not d[k]:
        del d[k]


def apply(c, ops, D):
    known, sk = texts(D), skill_dirs()
    projs = projects(js(H + "/.claude.json"))
    shown = {p["name"]: p for p in D["projects"]}

    def files(name):
        """The files that decide for a project, the personal one last."""
        if not name:
            return [SETTINGS]
        if name not in shown:
            raise Stop(f"The project {name} no longer exists.")
        r = projs[name][0]
        return [r + "/.claude/settings.json", r + "/.claude/settings.local.json"]

    for o in sorted(ops, key=lambda o: o["t"] == "place"):
        t = o["t"]
        if t == "text":
            d = known.get(o["path"])
            if not d or d["ro"]:
                raise Stop(f"{o['path']} cannot be changed from here.")
            if d["sha"] != o["base"]:
                raise Stop(f"{o['path']} was changed by something else after you opened it. Copy your text and reload.")
            c.write(H + o["path"][1:] if o["path"].startswith("~/") else o["path"], o["body"].encode())
        elif t == "approve":
            if o["name"] not in sk or o["project"] not in projs:
                raise Stop(f"{o['name']} or {o['project']} no longer exists.")
            root = projs[o["project"]][0]

            def f(d):
                l = [x for x in d.get(o["name"], []) if x != root] + ([root] if o["on"] else [])
                d[o["name"]] = l
                drop(d, o["name"])
            c.json(APPROVALS, f)
        elif t == "set":
            key, v = o["key"], o.get("value") or ""
            if key not in KEYS or not isinstance(v, str) or not re.fullmatch(r"[\w .\[\]/:-]{0,80}", v) or \
                    (key == "effort" and v and v not in LEVELS):
                raise Stop("Invalid value.")

            def f(d):
                if o.get("model"):
                    if not re.fullmatch(r"claude-[a-z0-9-]{1,60}", o["model"]):
                        raise Stop("Invalid model.")
                    ms = d.setdefault("modelSettings", {})
                    m = ms.setdefault(o["model"], {})
                    m["effortLevel"] = v
                    drop(m, "effortLevel"), drop(ms, o["model"]), drop(d, "modelSettings")
                else:
                    d[KEYS[key]] = v
                    drop(d, KEYS[key])
            if o.get("model") and (o["project"] or key != "effort"):
                raise Stop("Invalid value.")
            c.json(files(o["project"])[-1], f)
        elif t == "rule":
            k = o["kind"]
            if k not in KINDS or any(not isinstance(x, str) or not x.strip() or len(x) > 2000 or "\n" in x for x in o["add"]):
                raise Stop("Invalid rule.")
            fs = files(o["project"])
            for p in fs:
                def f(d):
                    pm = d.setdefault("permissions", {})
                    l = [x for x in pm.get(k) or [] if not (isinstance(x, str) and mask(x) in o["remove"])]
                    if p == fs[-1]:
                        l += [x.strip() for x in o["add"] if x.strip() not in l]
                    if l or pm.get(k):
                        pm[k] = l
                        drop(pm, k)
                    drop(d, "permissions")
                c.json(p, f)
        elif t == "mcp":
            n, fs = o["name"], files(o["project"])
            if not re.fullmatch(r"[^\n\"]{1,120}", n):
                raise Stop("Invalid name.")
            inj = o["project"] and n in (js(projs[o["project"]][0] + "/.mcp.json").get("mcpServers") or {})
            for p in fs:
                def f(d):
                    if o["on"]:
                        for key, hit in (("deniedMcpServers", lambda e: isinstance(e, dict) and e.get("serverName") == n),
                                         ("disabledMcpjsonServers", lambda e: e == n)):
                            if any(hit(e) for e in d.get(key) or []):
                                d[key] = [e for e in d[key] if not hit(e)]
                                drop(d, key)
                    elif p == fs[-1]:
                        key, e = ("disabledMcpjsonServers", n) if inj else ("deniedMcpServers", {"serverName": n})
                        if e not in (d.get(key) or []):
                            d[key] = (d.get(key) or []) + [e]
                c.json(p, f)
        elif t == "place":
            n = o["name"]
            if n not in sk:
                raise Stop(f"{n} no longer exists.")
            if o["group"] not in GROUPS or o["cat"] not in D["cats"]:
                raise Stop("Unknown group or category.")
            c.keep(SETTINGS), c.keep(HIDDEN)
            to = f"{SK}/{o['group']}/{o['cat']}/{n}"
            if to != sk[n][2]:
                c.move(sk[n][2], to)
        else:
            raise Stop("Unknown change.")
    if c.moves:
        sync()


def save(req):
    ops, labels = req["ops"], [str(x)[:200] for x in req["labels"]][:200]
    if not ops:
        raise Stop("Nothing to save.")
    c = Change()
    try:
        apply(c, ops, collect())
        ident = time.strftime("%Y%m%d-%H%M%S")
        while os.path.exists(f"{BACK}/{ident}"):
            ident += "x"
        os.makedirs(f"{BACK}/{ident}", mode=0o700)
        fs = []
        for i, (p, b) in enumerate(c.before.items()):
            now = raw(p)
            if now == b and not any(p.startswith(a + "/") for a, _ in c.moves):
                continue
            if b is not None:
                put(f"{BACK}/{ident}/{i}", b)
            fs.append({"path": p, "copy": None if b is None else str(i), "after": sha(raw(moved(p, c.moves)) or b"")})
        put(f"{BACK}/{ident}/manifest.json", json.dumps(
            {"time": int(time.time()), "labels": labels, "files": fs, "moves": c.moves, "links": c.links},
            indent=2, ensure_ascii=False).encode())
    except BaseException:
        c.rollback()
        raise
    return {"ok": True, "id": ident}


def moved(p, moves):
    for a, b in moves:
        if p.startswith(a + "/"):
            return b + p[len(a):]
    return p


def undo(req):
    if not re.fullmatch(r"[\dx-]{10,40}", req["id"]):
        raise Stop("Unknown save.")
    d = f"{BACK}/{req['id']}"
    m = js(d + "/manifest.json")
    if not m or m.get("undone"):
        raise Stop("This save is already undone or does not exist.")
    for f in m["files"]:
        if sha(raw(moved(f["path"], m["moves"])) or b"") != f["after"]:
            raise Stop(f"{tilde(f['path'])} was changed after the save, so it was not overwritten. "
                       f"The old version is in {tilde(d)}.")
    for a, b in m["moves"]:
        if os.path.lexists(a) or not os.path.lexists(b):
            raise Stop(f"{tilde(b)} was moved after the save.")
    c = Change()
    for f in m["files"]:
        c.before[moved(f["path"], m["moves"])] = raw(moved(f["path"], m["moves"]))
    try:
        for a, b in reversed(m["moves"]):
            os.rename(b, a)
            c.moves.append([b, a])
        for l, a, b in m["links"]:
            if os.path.islink(l) and os.readlink(l) == b:
                relink(l, a)
                c.links.append([l, b, a])
        for f in m["files"]:
            if f["copy"] is None:
                if os.path.exists(f["path"]):
                    os.unlink(f["path"])
            else:
                put(f["path"], raw(f"{d}/{f['copy']}"))
        if m["moves"]:
            sync()
        m["undone"] = True
        put(d + "/manifest.json", json.dumps(m, indent=2, ensure_ascii=False).encode())
    except BaseException:
        c.rollback()
        raise
    return {"ok": True}


def main():
    os.makedirs(DIR, mode=0o700, exist_ok=True)
    with open(DIR + "/lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        cmd = sys.argv[1] if len(sys.argv) > 1 else ""
        if cmd == "read":
            put(DIR + "/state.json", json.dumps(collect(), ensure_ascii=False).encode())
            return {"ok": True, "v": V}
        if cmd in ("save", "undo"):
            return {"save": save, "undo": undo}[cmd](json.load(sys.stdin))
        raise Stop("Usage: claude.py read | save | undo")


try:
    print(json.dumps(main(), ensure_ascii=False))
except Stop as e:
    print(json.dumps({"error": str(e)}, ensure_ascii=False))
except Exception as e:
    print(json.dumps({"error": f"Unexpected error: {type(e).__name__}: {e}"}, ensure_ascii=False))
    sys.exit(1)
