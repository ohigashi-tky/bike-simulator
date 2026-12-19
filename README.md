# バイクシュミレーター

> このブランチ（`lab`）は改善版。完成版（`main`）と見た目・操作は同じで、描画の負荷を下げる変更だけを足してある。
> 公開先（プレビュー）: https://lab.bike-simulator.pages.dev ／ 完成版: https://bike-simulator.pages.dev

YZF-R1・MT-09 SP・CB400SF の加速と排気音を、高速道路の走行ビューとメーターで体験できるブラウザ用のバイクシュミレーター。

- `public/index.html` 1枚で完結（ビルド不要、外部ライブラリなし）
- 排気音は Web Audio でその場で合成
- 加速・最高速は各車の公表スペックと実測値に合わせた物理計算

## 公開

https://bike-simulator.pages.dev

Cloudflare Pages にこのリポジトリを接続してあり、`main` への push で自動的に公開される。

- ビルドコマンド: なし
- 公開ディレクトリ: `public`
