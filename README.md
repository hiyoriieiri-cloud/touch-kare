# タッチで反応する彼(イベント販促用)

iPad に置いて流す、触ると反応するキャラ映像。一度開けばネットなしで動く。

## ファイル
| 場所 | 中身 |
|---|---|
| `config.json` | **ここだけ触れば反応・セリフ・タイミングを変えられる** |
| `videos/` | 動画と元絵(`idle.mp4` `wave.mp4` `still.png` など) |
| `serifu/` | セリフ画像(透明PNG) |
| `icons/` | ホーム画面のアイコン(`tools/make_icons.py` で still.png から作る) |
| `index.html` `style.css` `app.js` | 画面と動き |
| `sw.js` `manifest.webmanifest` | オフライン保存と「ホーム画面に追加」用 |
| `tools/serve.py` | iPad で試すためのローカルサーバー |

## config.json の書き方
```jsonc
{
  "background": "#ffe806",       // 背景色(動画の黄色に合わせる)
  "fit": "contain",              // contain=全体を見せる / cover=画面いっぱい(端が切れる)
  "hint": "TOUCH!",              // 待機中に点滅する文字(空にすると出ない)
  "hintY": 66,                   // その文字の高さ(動画の枠の上から何%か)
  "fadeSeconds": 0.3,            // 反応動画に切り替わるときのフェード

  "idle": "videos/idle.mp4",     // 待機ループ

  "steps": ["wave"],             // タッチ1回目・2回目・3回目…に出す反応。最後のものが以後くり返される
  "resetAfterSeconds": 30,       // この秒数さわられなかったら1回目に戻る

  "rare": { "chance": 0.1, "reactions": ["phone"] },  // 10回に1回くらい出るレア反応

  "reactions": {
    "wave": {
      "video": "videos/wave.mp4",
      "lines": [
        // start〜end 秒のあいだ吹き出しを出す。x / y で吹き出しの左上の位置(動画の枠に対する%、省略時 5 / 9)
        { "text": "ん？ どうした", "start": 4.3, "end": 7.8 },
        // 画像の吹き出しを使うとき(透明PNGを serifu/ に入れる)。x / y が左上の位置、w が幅(どれも枠に対する%)
        { "image": "serifu/n_doshita.png", "text": "ん？どした？", "start": 4.3, "end": 7.8, "x": 66, "y": 6, "w": 30 }
      ]
    }
  },

  "promo": { "enabled": false, ... }  // 反応のあとに作品名・頒布情報を出す(true で有効)
}
```
- セリフを2つ以上出したいときは `lines` に並べる。改行は `\n`
- 反応を増やすとき:動画を `videos/` に入れて、`reactions` に追加し、`steps` か `rare` に名前を書く

## iPad で試す(同じ Wi-Fi)
```bash
.venv/bin/python touch-kare/tools/serve.py
```
表示されたアドレス(`http://192.168.…:8000/`)を iPad の Safari で開く。
- `?debug` をつけると確認用の表示が出る(起動からの時間、反応回数、オフライン準備の状態)
- `?debug&soak=8` で8秒ごとに自動で反応する(何時間も回して止まらないかの確認用)
- この開き方ではオフライン保存は働かない(iPad の決まりで、https のときだけ)。オフラインの確認は本番の置き場所で

## 本番の置き場所に置いたあと
1. iPad の Safari で開く → 共有ボタン →「ホーム画面に追加」
2. ホーム画面のアイコンから開き、`?debug` 付きで「オフライン ○ 準備OK」を確認(または機内モードで開いて動けばOK)
3. 設定 > 画面表示と明るさ > 自動ロック を「なし」
4. 設定 > アクセシビリティ > アクセスガイド をオン(「画面の自動ロック」も「しない」に)→ アプリを開いてサイドボタン3回

内容を直したら:置き場所を更新 → ネットのある場所で iPad のアプリを1回開く → 閉じてもう一度開くと新しい版になる。
