# Yozora 夜空

プロジェクトのディレクトリで `docker compose up -d --build --wait` を実行し、[カウントダウン](http://127.0.0.1:8080/)または[残り12秒からのリハーサル](http://127.0.0.1:8080/?rehearse=12)を開きます。スピーカーを押すと音が有効になります。設定から言語、タイムゾーン、投影モード、オフラインパックを選べます。思い出は端末だけに保存されます。

初回は `docker compose logs yozora` に表示される15分間有効な使い捨てリンクで管理者を作成します。ログは公開しないでください。未設定の場合は `docker compose exec yozora /app/yozora setup reset` で再発行できます。データベースと素材は名前付きボリュームに保存されます。更新前にバックアップしてください。公開時には YOZORA_BASE_URL に HTTPS のオリジンを指定し、WebSocket を転送します。

[導入と開発](../README.md) · [検証記録](VALIDATION.md) · [AGPL v3](../LICENSE) · [素材情報](../ASSET-LICENSES.md)
