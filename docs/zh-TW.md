# Yozora 夜空

在專案目錄執行 `docker compose up -d --build --wait`，即可開啟[主站](http://127.0.0.1:8080/)或[最後 12 秒的私人預演](http://127.0.0.1:8080/?rehearse=12)。點選喇叭開啟聲音，在設定中選擇時區、語言、投影模式與離線包。年度回憶只儲存在本機。

以 `docker compose logs yozora` 取得有效 15 分鐘的單次管理員設定連結，請勿分享日誌。尚未建立管理員時可用 `docker compose exec yozora /app/yozora setup reset` 重新簽發。資料庫與上傳素材存放在命名磁碟區，升級前請先備份。對外部署時設定 YOZORA_BASE_URL，使用 HTTPS 並轉發 WebSocket。

[部署和開發](../README.md) · [驗收記錄](VALIDATION.md) · [AGPL v3](../LICENSE) · [素材來源](../ASSET-LICENSES.md)
