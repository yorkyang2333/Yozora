# Yozora

Build and start the single-container server with `docker compose up -d --build --wait`. Visit the [countdown](http://127.0.0.1:8080/) or [rehearse the last twelve seconds](http://127.0.0.1:8080/?rehearse=12). Tap the speaker to enable audio. Settings include language, time zone, projector mode, local memories, export and an optional offline pack.

Both scenes follow the selected time zone through sunrise and sunset. A daytime event fades into night for the fireworks. In Settings → Companion, pick one of 15 characters and a front, side or back view. Save the scene again to take all three views of the new companion offline. Director rehearsals pause at 03:00. Select “Back to live” to enable live controls.

Use `docker compose logs yozora` locally to obtain the single-use owner setup link. It expires after 15 minutes. Before an owner exists, `docker compose exec yozora /app/yozora setup reset` issues a new one. Keep the logs private. Back up the site before upgrading. The named volume stores the database and uploaded assets. Set YOZORA_BASE_URL to the exact HTTPS origin behind a reverse proxy and forward WebSocket upgrades.

[Deployment and source](../README.md) · [Validation](VALIDATION.md) · [AGPL v3](../LICENSE) · [Asset credits](../ASSET-LICENSES.md)
