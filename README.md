# 🌱 KEVSEC Garden — Maslanka Garden Intelligence

A self-hosted garden & lawn-care dashboard (live at **garden.kevsec.com**). It turns
live weather, soil, and rainfall data into actionable watering / mowing / fertilizing
guidance for your specific plants and USDA zone — plus an AI plant identifier and
**AI growth-stage detection** from your own photos.

## Features

- **Today** — frost risk, "water today" / "mow" status, a 7-day forecast with
  per-plant watering recommendations, and live soil moisture by depth.
- **Watering** — per-plant 7-day schedule from rainfall deficit vs. each plant's
  weekly need, a manual watering log, and a precipitation-history chart.
- **Mowing & fertilizer** — days-since-mow, best-day-to-mow forecast, Zone-aware
  fertilizer windows, and logs.
- **Plants & Photos**
  - 🔬 **AI Plant Identifier** — identify a plant from a photo (Claude vision).
  - 🌼 **AI Growth-Stage Detection** — every uploaded photo is auto-tagged with
    its growth stage (Seedling → Vegetative → Budding → Flowering → …), a confidence
    level, and a zone-specific care tip, with a per-plant **growth timeline**.
- **Invasive species watch** — common North American invasives with month-by-month
  "active now" guidance.
- **Daily report** — a morning briefing summarizing everything above.
- **PWA** — installable, dark/light theme, mobile bottom-nav.

## Tech

- **Flask** proxy app; garden/weather data is computed by a companion dashboard
  backend and fetched over an internal key.
- **Pillow** for photo processing · **Open-Meteo** for weather/soil/precip.
- **Claude vision** (Haiku) for plant ID + growth stage — works via either an
  `ANTHROPIC_API_KEY` or a local Claude subscription bridge (`claude_api.py`).

## Setup

```bash
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then fill in your values
python app.py               # serves on 127.0.0.1:5572
```

Put nginx / Cloudflare in front for TLS. See `.env.example` for required variables.

## Notes

- User data (plant lists, photos, settings, accounts) lives in `data/` and
  `static/photos/` — both git-ignored. Bring your own.
- Defaults to Central time / USDA Zone 5b; set your location in-app.

---
🤖 Built with [Claude Code](https://claude.com/claude-code)
