# バイク加速シュミレーター

YZF-R1・MT-09 SP・CB400SF の加速と排気音を、高速道路の走行ビューとメーターで体験できるブラウザ用シミュレーター。

- `public/index.html` 1枚で完結（ビルド不要、外部ライブラリなし）
- 排気音は Web Audio でその場で合成
- 加速・最高速は各車の公表スペックと実測値に合わせた物理計算

## 公開

Cloudflare にこのリポジトリを接続すると、`main` への push で自動的に公開される。

- ビルドコマンド: なし
- 公開ディレクトリ: `public`（Workers の場合は `wrangler.jsonc` の設定で `npx wrangler deploy`）
