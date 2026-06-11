#!/usr/bin/env python3
"""
garden.kevsec.com — Maslanka Garden Intelligence
Proxy app: all garden data comes from kevsec-dashboard via internal key.
"""
import os, json, uuid, datetime, hashlib, time, re
from pathlib import Path
from functools import wraps
from flask import (Flask, render_template, request, session,
                   redirect, url_for, jsonify, send_from_directory)
import requests as _req
from dotenv import load_dotenv
from PIL import Image
import io, base64
import sys as _sys
_sys.path.insert(0, "/opt/kevsec-dashboard/scripts")
try:
    from claude_api import ask_vision as _ask_vision
    _VISION_OK = True
except Exception:
    _VISION_OK = False

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "garden-secret-fallback")
app.config["SESSION_COOKIE_DOMAIN"] = ".kevsec.com"   # SSO across *.kevsec.com
app.config["SESSION_COOKIE_NAME"] = "kevsso"   # fresh name so stale cookies cannot shadow
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.permanent_session_lifetime = 7776000  # 90 days (SSO)

DASH_URL  = os.environ.get("DASHBOARD_URL", "http://127.0.0.1:5555")
DASH_KEY  = os.environ.get("DASHBOARD_INTERNAL_KEY", "")
USERNAME  = os.environ.get("GARDEN_USERNAME", "slankey")
PASS_HASH = os.environ.get("GARDEN_PASSWORD_HASH", "")

USERS_FILE    = os.path.join(os.path.dirname(__file__), "data", "users.json")
SETTINGS_FILE = os.path.join(os.path.dirname(__file__), "data", "settings.json")

_DEFAULT_SETTINGS = {
    "zipcode": "53074", "city": "Port Washington", "state": "WI",
    "lat": 43.381167, "lon": -87.889941,
    "tz": "America/Chicago", "zone": "5b",
    "location_label": "Port Washington, WI 53074 — USDA Zone 5b",
}

def _load_settings():
    try:
        with open(SETTINGS_FILE) as f:
            s = json.load(f)
        merged = dict(_DEFAULT_SETTINGS)
        merged.update(s)
        merged["_is_default"] = False
        return merged
    except Exception:
        d = dict(_DEFAULT_SETTINGS)
        d["_is_default"] = True  # triggers first-run setup modal
        return d

def _save_settings(data):
    os.makedirs(os.path.dirname(SETTINGS_FILE), exist_ok=True)
    with open(SETTINGS_FILE, "w") as f:
        json.dump(data, f, indent=2)

def _lat_to_zone(lat):
    if lat >= 49: return "3"
    if lat >= 45: return "4"
    if lat >= 40: return "5b"
    if lat >= 37: return "6"
    if lat >= 33: return "7"
    if lat >= 28: return "8"
    if lat >= 24: return "9"
    return "10"

def _load_users():
    """Load extra users from data/users.json. Primary owner always comes from env."""
    users = {USERNAME: PASS_HASH}
    try:
        with open(USERS_FILE) as f:
            users.update(json.load(f))
    except Exception:
        pass
    return users

PHOTOS_DIR   = os.path.join(os.path.dirname(__file__), "static", "photos")
PHOTOS_META  = os.path.join(os.path.dirname(__file__), "data", "plant_photos.json")
PLANTS_DIR   = os.path.join(os.path.dirname(__file__), "data", "plants")
os.makedirs(PHOTOS_DIR, exist_ok=True)
os.makedirs(PLANTS_DIR, exist_ok=True)

PLANT_KEYS = ["lawn", "azalea", "wildflowers", "catnip"]  # fallback only

_DEFAULT_PLANTS = [
    {"key": "lawn",        "name": "Lawn",        "icon": "🌿", "sci": "Mixed cool-season turf",     "desc": "Your lawn needs about 1\" of water per week.", "water_per_week_in": 1.0},
    {"key": "azalea",      "name": "Azaleas",      "icon": "🌸", "sci": "Rhododendron spp.",           "desc": "Azaleas prefer slightly acidic, well-drained soil.", "water_per_week_in": 1.0},
    {"key": "wildflowers", "name": "Wildflowers",  "icon": "🌼", "sci": "Native mix",                  "desc": "Native wildflowers are drought-tolerant once established.", "water_per_week_in": 0.5},
    {"key": "catnip",      "name": "Catnip",       "icon": "🐱", "sci": "Nepeta cataria",              "desc": "Catnip is a hardy perennial herb.", "water_per_week_in": 0.5},
]

def _load_plants(user):
    path = os.path.join(PLANTS_DIR, f"{user}.json")
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return list(_DEFAULT_PLANTS)

def _save_plants(user, plants):
    path = os.path.join(PLANTS_DIR, f"{user}.json")
    with open(path, "w") as f:
        json.dump(plants, f, indent=2)

def _get_plant_keys(user):
    return [p["key"] for p in _load_plants(user)]

def _plant_status(plant, rain_7d, manual_in, rain_3d_ahead):
    need = plant.get("water_per_week_in", 1.0)
    effective = rain_7d + manual_in
    deficit = max(0.0, need - effective)
    water_now = deficit > 0.2
    if effective >= need * 0.9:
        status = "GOOD"
    elif deficit < 0.4:
        status = "LOW"
    else:
        status = "DRY"
    if water_now and rain_3d_ahead >= deficit * 0.8:
        tip = f"Forecast rain ({rain_3d_ahead:.1f}\") should cover this soon."
    elif water_now:
        tip = f"Apply ~{deficit:.1f}\" to meet this week's need."
    else:
        tip = ""
    return {
        "name": plant["name"], "icon": plant.get("icon", "🌱"),
        "key": plant["key"], "sci": plant.get("sci", ""),
        "water_now": water_now, "status": status,
        "deficit": round(deficit, 2), "need_in": round(need, 2),
        "rain_7d": round(rain_7d, 2), "manual_in": round(manual_in, 2),
        "effective_rain": round(effective, 2), "tip": tip,
    }

# ── Auth ──────────────────────────────────────────────────────────────────────

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user" not in session:
            if request.path.startswith("/api/"):
                return jsonify({"error": "unauthorized"}), 401
            return redirect(url_for("login_page"))
        return f(*args, **kwargs)
    return decorated

@app.route("/login", methods=["GET", "POST"])
def login_page():
    if "user" in session:
        return redirect(url_for("index"))
    error = None
    if request.method == "POST":
        uname = request.form.get("username", "").strip()
        pw    = request.form.get("password", "")
        phash = hashlib.sha256(pw.encode()).hexdigest()
        users = _load_users()
        if any(_k.lower() == uname.lower() and users[_k] == phash for _k in users):
            session.permanent = True
            session["user"] = uname
            return redirect(url_for("index"))
        error = "Invalid username or password."
    return render_template("login.html", error=error)

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login_page"))

# ── Main page ─────────────────────────────────────────────────────────────────

@app.route("/")
@login_required
def index():
    return render_template("index.html")

# ── Settings ──────────────────────────────────────────────────────────────────

@app.route("/settings")
@login_required
def settings_page():
    return render_template("settings.html", settings=_load_settings())

@app.route("/api/settings", methods=["GET"])
@login_required
def api_settings_get():
    return jsonify(_load_settings())

@app.route("/api/settings/dismiss", methods=["POST"])
@login_required
def api_settings_dismiss():
    """Save default settings so the first-run modal never appears again."""
    d = dict(_DEFAULT_SETTINGS)
    d["_is_default"] = False
    _save_settings(d)
    return jsonify({"ok": True})

@app.route("/api/settings", methods=["POST"])
@login_required
def api_settings_post():
    body = request.get_json(silent=True) or {}
    zipcode = str(body.get("zipcode", "")).strip()
    lat_override = body.get("lat")
    lon_override = body.get("lon")

    if lat_override is not None and lon_override is not None:
        # Direct lat/lon provided (from browser geolocation)
        lat, lon = float(lat_override), float(lon_override)
        city  = body.get("city", "Unknown")
        state = body.get("state", "")
        tz    = body.get("tz", "America/Chicago")
        zip_  = zipcode or ""
    elif zipcode:
        # Geocode the zip via Open-Meteo
        try:
            r = _req.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": zipcode, "count": 1, "language": "en", "format": "json"},
                timeout=10)
            results = r.json().get("results", [])
            if not results:
                return jsonify({"error": "ZIP code not found — try entering city name"}), 400
            res = results[0]
            lat   = res["latitude"]
            lon   = res["longitude"]
            city  = res.get("name", "Unknown")
            state = res.get("admin1", "")
            tz    = res.get("timezone", "America/Chicago")
            zip_  = zipcode
        except Exception as e:
            return jsonify({"error": f"Geocode failed: {e}"}), 500
    else:
        return jsonify({"error": "Provide zipcode or lat/lon"}), 400

    zone = _lat_to_zone(lat)
    state_abbr = state[:2].upper() if len(state) >= 2 else state
    loc_label = f"{city}, {state_abbr} — USDA Zone {zone}"
    settings = {
        "zipcode": zip_, "city": city, "state": state,
        "lat": round(lat, 6), "lon": round(lon, 6),
        "tz": tz, "zone": zone,
        "location_label": loc_label,
    }
    _save_settings(settings)
    return jsonify({"ok": True, "settings": settings})

# ── Dashboard proxy ───────────────────────────────────────────────────────────

def _dash(path, method="GET", body=None, params=None):
    """Forward a request to the dashboard with the internal key."""
    headers = {"X-Garden-Key": DASH_KEY, "Content-Type": "application/json"}
    url = f"{DASH_URL}{path}"
    try:
        resp = _req.request(method, url, headers=headers,
                            json=body, params=params, timeout=60)
        return resp.json(), resp.status_code
    except Exception as e:
        return {"error": str(e)}, 500

@app.route("/api/garden")
@login_required
def api_garden():
    force = request.args.get("force", "")
    settings = _load_settings()
    params = {
        "lat": settings["lat"], "lon": settings["lon"],
        "tz": settings["tz"], "location": settings["location_label"],
    }
    if force:
        params["force"] = force
    data, code = _dash("/api/garden", params=params)
    if code != 200:
        return jsonify(data), code

    # Override plants with per-user plant list + computed statuses
    user = session.get("user", "")
    user_plants = _load_plants(user)
    rain_7d       = float(data.get("rain_7d") or 0.0)
    rain_3d_ahead = float(data.get("rain_3d_ahead") or 0.0)

    # Sum manual watering per plant for the past 7 days
    wlog, _ = _dash("/api/watering_log")
    manual = {}
    if isinstance(wlog, list):
        cutoff = (datetime.datetime.now() - datetime.timedelta(days=7)).strftime("%Y-%m-%d")
        for entry in wlog:
            if entry.get("date", "") >= cutoff:
                k = entry.get("plant", "")
                manual[k] = manual.get(k, 0.0) + (entry.get("amount_in") or 0.0)

    data["plants"] = [
        _plant_status(p, rain_7d, manual.get(p["key"], 0.0), rain_3d_ahead)
        for p in user_plants
    ]
    return jsonify(data), 200

@app.route("/api/watering")
@login_required
def api_watering():
    force = request.args.get("force", "")
    data, code = _dash("/api/watering", params={"force": force} if force else None)
    return jsonify(data), code

@app.route("/api/watering_log", methods=["GET"])
@login_required
def api_watering_log_get():
    data, code = _dash("/api/watering_log")
    return jsonify(data), code

@app.route("/api/watering_log", methods=["POST"])
@login_required
def api_watering_log_post():
    data, code = _dash("/api/watering_log", method="POST", body=request.get_json())
    return jsonify(data), code

@app.route("/api/watering_log/<int:idx>", methods=["DELETE"])
@login_required
def api_watering_log_delete(idx):
    data, code = _dash(f"/api/watering_log/{idx}", method="DELETE")
    return jsonify(data), code

@app.route("/api/mowing_log", methods=["GET"])
@login_required
def api_mowing_log_get():
    data, code = _dash("/api/mowing_log")
    return jsonify(data), code

@app.route("/api/mowing_log", methods=["POST"])
@login_required
def api_mowing_log_post():
    data, code = _dash("/api/mowing_log", method="POST", body=request.get_json())
    return jsonify(data), code

@app.route("/api/mowing_log/<int:idx>", methods=["DELETE"])
@login_required
def api_mowing_log_delete(idx):
    data, code = _dash(f"/api/mowing_log/{idx}", method="DELETE")
    return jsonify(data), code

@app.route("/api/fertilizer_log", methods=["GET"])
@login_required
def api_fertilizer_log_get():
    data, code = _dash("/api/fertilizer_log")
    return jsonify(data), code

@app.route("/api/fertilizer_log", methods=["POST"])
@login_required
def api_fertilizer_log_post():
    data, code = _dash("/api/fertilizer_log", method="POST", body=request.get_json())
    return jsonify(data), code

@app.route("/api/fertilizer_log/<int:idx>", methods=["DELETE"])
@login_required
def api_fertilizer_log_delete(idx):
    data, code = _dash(f"/api/fertilizer_log/{idx}", method="DELETE")
    return jsonify(data), code

# ── AI growth-stage detection (once per photo, via Claude subscription) ───────
_GROWTH_STAGES = ["Seedling", "Vegetative", "Budding", "Flowering", "Fruiting",
                  "Seeding", "Dormant", "Unhealthy"]
_GROWTH_PROMPT = (
    "Identify the GROWTH STAGE of the main plant in this photo. Respond with ONLY "
    "compact JSON, no markdown: "
    '{"stage":"<one of: Seedling, Vegetative, Budding, Flowering, Fruiting, Seeding, '
    'Dormant, Unhealthy>","emoji":"<one emoji>","confidence":"<high|medium|low>",'
    '"note":"<one short, specific care tip for this stage in USDA Zone 5b>"}'
)


def _analyze_growth_stage(filepath, plant_name):
    """Return a growth-stage dict for the image, or None if unavailable."""
    if not _VISION_OK:
        return None
    try:
        img = Image.open(filepath).convert("RGB")
        if img.width > 512:
            img = img.resize((512, int(img.height * 512 / img.width)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=70)
        b64 = base64.b64encode(buf.getvalue()).decode()
        prompt = f"Plant: {plant_name}. Month: {datetime.datetime.now():%B}. " + _GROWTH_PROMPT
        raw = _ask_vision("Reply only with the requested JSON. Be concise.",
                          prompt, b64, max_tokens=200)
        m = re.search(r"\{.*\}", raw, re.S)
        data = json.loads(m.group()) if m else {}
        stage = str(data.get("stage", "Unknown")).strip()[:24]
        conf = data.get("confidence", "")
        if isinstance(conf, (int, float)):
            conf = "high" if conf >= 0.75 else "medium" if conf >= 0.5 else "low"
        return {
            "stage": stage or "Unknown",
            "stage_emoji": (str(data.get("emoji", "")).strip() or "\U0001f331")[:4],
            "stage_confidence": str(conf or "low")[:8],
            "stage_note": str(data.get("note", "")).strip()[:220],
            "analyzed_at": datetime.datetime.now().isoformat(),
        }
    except Exception as e:
        app.logger.warning("growth-stage analysis failed: %s", e)
        return None


def _load_photos():
    try:
        with open(PHOTOS_META) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {k: [] for k in PLANT_KEYS}

def _save_photos(data):
    with open(PHOTOS_META, "w") as f:
        json.dump(data, f)

@app.route("/api/plants", methods=["GET"])
@login_required
def api_plants_get():
    return jsonify(_load_plants(session["user"]))

@app.route("/api/plants", methods=["POST"])
@login_required
def api_plants_post():
    body = request.get_json(silent=True) or {}
    name = body.get("name", "").strip()[:60]
    if not name:
        return jsonify({"error": "name required"}), 400
    key = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')[:30]
    plants = _load_plants(session["user"])
    if any(p["key"] == key for p in plants):
        key = key + "_" + str(int(time.time()))[-4:]
    plant = {
        "key": key, "name": name,
        "icon": body.get("icon", "🌱"),
        "sci":  body.get("sci",  "").strip()[:80],
        "desc": body.get("desc", "").strip()[:200],
        "water_per_week_in": float(body.get("water_per_week_in", 1.0)),
    }
    plants.append(plant)
    _save_plants(session["user"], plants)
    return jsonify({"ok": True, "plant": plant})

@app.route("/api/plants/<key>", methods=["DELETE"])
@login_required
def api_plants_delete(key):
    plants = _load_plants(session["user"])
    new_plants = [p for p in plants if p["key"] != key]
    if len(new_plants) == len(plants):
        return jsonify({"error": "not found"}), 404
    _save_plants(session["user"], new_plants)
    return jsonify({"ok": True})

# ── Photo management ──────────────────────────────────────────────────────────

@app.route("/api/photos/<plant>", methods=["GET"])
@login_required
def api_photos_get(plant):
    if plant not in _get_plant_keys(session["user"]):
        return jsonify({"error": "unknown plant"}), 400
    photos = _load_photos()
    return jsonify(photos.get(plant, []))

@app.route("/api/photos/<plant>", methods=["POST"])
@login_required
def api_photos_post(plant):
    if plant not in _get_plant_keys(session["user"]):
        return jsonify({"error": "unknown plant"}), 400
    if "photo" not in request.files:
        return jsonify({"error": "no file"}), 400
    f = request.files["photo"]
    if not f.filename:
        return jsonify({"error": "empty filename"}), 400
    caption = request.form.get("caption", "").strip()[:120]
    try:
        img = Image.open(f.stream)
        img = img.convert("RGB")
        # Resize to max 1200px wide maintaining aspect ratio
        if img.width > 1200:
            ratio = 1200 / img.width
            img = img.resize((1200, int(img.height * ratio)), Image.LANCZOS)
        photo_id = str(uuid.uuid4())
        filename = f"{plant}_{photo_id}.jpg"
        filepath = os.path.join(PHOTOS_DIR, filename)
        img.save(filepath, "JPEG", quality=85)
    except Exception as e:
        return jsonify({"error": f"image processing failed: {e}"}), 400

    photos = _load_photos()
    if plant not in photos:
        photos[plant] = []
    entry = {
        "id": photo_id,
        "filename": filename,
        "caption": caption,
        "uploaded_at": datetime.datetime.now().isoformat()
    }
    # Growth-stage analysis — one cheap call at upload time, then cached
    _pname = next((p["name"] for p in _load_plants(session["user"]) if p["key"] == plant), plant)
    _stage = _analyze_growth_stage(filepath, _pname)
    if _stage:
        entry.update(_stage)
    photos[plant].append(entry)
    _save_photos(photos)
    return jsonify({"ok": True, "photo": entry})

@app.route("/api/photos/<plant>/<photo_id>", methods=["DELETE"])
@login_required
def api_photos_delete(plant, photo_id):
    if plant not in _get_plant_keys(session["user"]):
        return jsonify({"error": "unknown plant"}), 400
    photos = _load_photos()
    plant_photos = photos.get(plant, [])
    entry = next((p for p in plant_photos if p["id"] == photo_id), None)
    if not entry:
        return jsonify({"error": "not found"}), 404
    # Delete file
    filepath = os.path.join(PHOTOS_DIR, entry["filename"])
    try:
        os.remove(filepath)
    except FileNotFoundError:
        pass
    photos[plant] = [p for p in plant_photos if p["id"] != photo_id]
    _save_photos(photos)
    return jsonify({"ok": True})

@app.route("/api/photos/<plant>/<photo_id>/analyze", methods=["POST"])
@login_required
def api_photo_analyze(plant, photo_id):
    if plant not in _get_plant_keys(session["user"]):
        return jsonify({"error": "unknown plant"}), 400
    photos = _load_photos()
    entry = next((p for p in photos.get(plant, []) if p["id"] == photo_id), None)
    if not entry:
        return jsonify({"error": "not found"}), 404
    fp = os.path.join(PHOTOS_DIR, entry["filename"])
    pname = next((p["name"] for p in _load_plants(session["user"]) if p["key"] == plant), plant)
    stage = _analyze_growth_stage(fp, pname)
    if not stage:
        return jsonify({"ok": False, "error": "AI analysis unavailable right now"}), 200
    entry.update(stage)
    _save_photos(photos)
    return jsonify({"ok": True, "photo": entry})


@app.route("/api/all_photos", methods=["GET"])
@login_required
def api_all_photos():
    return jsonify(_load_photos())

# ── AI Plant Identification ───────────────────────────────────────────────────

@app.route("/api/identify_plant", methods=["POST"])
@login_required
def api_identify_plant():
    """Identify a plant from a photo using Anthropic claude-haiku vision."""
    import base64, re as _re
    api_key = os.environ.get("ANTHROPIC_API_KEY", "")
    if not api_key:
        return jsonify({"error": "AI plant ID not configured — add ANTHROPIC_API_KEY to .env", "unconfigured": True}), 503
    if "photo" not in request.files:
        return jsonify({"error": "no photo"}), 400
    f = request.files["photo"]
    try:
        img = Image.open(f.stream).convert("RGB")
        if img.width > 800:
            img = img.resize((800, int(img.height * 800 / img.width)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=75)
        img_b64 = base64.b64encode(buf.getvalue()).decode()
    except Exception as e:
        return jsonify({"error": f"image error: {e}"}), 400

    prompt = (
        "You are a plant identification expert. Analyze this garden photo and respond with ONLY valid JSON "
        "(no markdown, no prose outside the JSON). Use this exact schema:\n"
        "{\n"
        '  "common_name": "string",\n'
        '  "scientific_name": "string",\n'
        '  "confidence": "high|medium|low",\n'
        '  "is_invasive": true|false,\n'
        '  "invasive_note": "string or null",\n'
        '  "care_tips": ["tip1", "tip2", "tip3"],\n'
        '  "seasonal_tip": "string"\n'
        "}\n"
        "Context: USDA Zone 5b, Port Washington WI, June. "
        "Identify the most prominent plant. care_tips should be 2-4 concise, zone-specific tips. "
        "seasonal_tip should be one sentence about what to do right now."
    )
    try:
        resp = _req.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": "claude-haiku-4-5-20251001",
                "max_tokens": 1024,
                "messages": [{
                    "role": "user",
                    "content": [
                        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": img_b64}},
                        {"type": "text", "text": prompt}
                    ]
                }]
            },
            timeout=30,
        )
        api_resp = resp.json()
        if resp.status_code != 200:
            err = api_resp.get("error", {}).get("message", f"HTTP {resp.status_code}")
            return jsonify({"error": err}), 500
        content = api_resp["content"][0]["text"].strip()
        # Extract JSON from response (may be wrapped in markdown code block)
        m = _re.search(r'\{[\s\S]*\}', content)
        if m:
            plant_data = json.loads(m.group())
        else:
            plant_data = {"common_name": "Unidentified", "confidence": "low", "care_tips": [content]}
        return jsonify({"ok": True, "plant": plant_data})
    except json.JSONDecodeError as e:
        return jsonify({"error": f"Could not parse AI response: {e}"}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/plants/<key>", methods=["PATCH"])
@login_required
def api_plants_patch(key):
    """Edit a plant's water requirement and/or description."""
    plants = _load_plants(session["user"])
    plant = next((p for p in plants if p["key"] == key), None)
    if not plant:
        return jsonify({"error": "not found"}), 404
    body = request.get_json(silent=True) or {}
    if "water_per_week_in" in body:
        plant["water_per_week_in"] = float(body["water_per_week_in"])
    if "desc" in body:
        plant["desc"] = str(body["desc"]).strip()[:200]
    if "icon" in body:
        plant["icon"] = str(body["icon"]).strip()[:4]
    _save_plants(session["user"], plants)
    return jsonify({"ok": True, "plant": plant})

# ── Daily report ──────────────────────────────────────────────────────────────

@app.route("/api/daily_report")
@login_required
def api_daily_report():
    settings = _load_settings()
    params = {
        "lat": settings["lat"], "lon": settings["lon"],
        "tz": settings["tz"], "location": settings["location_label"],
    }
    data, code = _dash("/api/garden", params=params)
    if code != 200:
        return jsonify({"error": "could not load garden data"}), 500
    # Apply user plants + manual watering (same logic as api_garden)
    user = session.get("user", "")
    user_plants = _load_plants(user)
    rain_7d       = float(data.get("rain_7d") or 0.0)
    rain_3d_ahead = float(data.get("rain_3d_ahead") or 0.0)
    wlog, _ = _dash("/api/watering_log")
    manual = {}
    if isinstance(wlog, list):
        cutoff = (datetime.datetime.now() - datetime.timedelta(days=7)).strftime("%Y-%m-%d")
        for entry in wlog:
            if entry.get("date", "") >= cutoff:
                k = entry.get("plant", "")
                manual[k] = manual.get(k, 0.0) + (entry.get("amount_in") or 0.0)
    data["plants"] = [
        _plant_status(p, rain_7d, manual.get(p["key"], 0.0), rain_3d_ahead)
        for p in user_plants
    ]
    return jsonify({"ok": True, "garden": data, "generated": datetime.datetime.now().isoformat()})

# ── Run ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5572, debug=False)
