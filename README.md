# LEAN SIXTY

スマホ（iPhone・Android）とPCのブラウザですぐ走れる、無料のバイクゲーム。ダウンロードと会員登録は不要。

**遊ぶ → https://leansixty.com** ／ [どんなゲームか](https://bike-simulator.pages.dev/about/)

公道コースやサーキットを走る、3Dのバイクレースゲーム。マン島の周回コース（60.7km）、富士、鈴鹿、奥多摩、榛名を収録。
YZF-R1・Ninja H2R・MT-09 SP・CB400SF に乗り、区間または全周のタイムと順位を競う。

- `public/index.html` と `public/a/` の素材だけで動く（ビルド不要。世界ランキングだけは `functions/` を使う）。描画は three.js（WebGL2）
- コースの線形・高低差は OpenStreetMap と Copernicus GLO-30 から作成。木・壁・家・観客・車体は 3D モデル
- 排気音は Web Audio でその場で合成。加速・最高速は各車の公表スペックと実測値に合わせた物理計算
- 選手名・記録は架空で、実在の大会やメーカーとは関係ない

## 公開

https://bike-simulator.pages.dev

Cloudflare Pages にこのリポジトリを接続してあり、`main` への push で自動的に公開される。

- ビルドコマンド: なし
- 公開ディレクトリ: `public`

## 世界ランキング

`functions/api/`（Cloudflare Pages Functions）と D1 データベースで動く。データベースのつなぎ先は `wrangler.jsonc`、表は最初の呼び出しで自動的に作られる。

- 保存するもの：端末で作った乱数の番号（ハッシュ）、6 文字までの名前、コース・車種・タイム、使った日時
- 走り出すときに署名つきの時刻を渡し、ゴールの記録と経過時間のつじつまを確かめる。`lib/limits.js` の「どんなに速く走っても出せないタイム」（道の形と車体の性能から計算）より速い記録は受け付けない
- `/stats` は利用状況のページ（鍵が要る）

## 素材

- 地図 © OpenStreetMap contributors（ODbL）
- 地形 Copernicus GLO-30：© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA
- 富士・鈴鹿・奥多摩・榛名の地形：国土地理院（標高タイル・地理院タイルを加工して作成）、「VIRTUAL SHIZUOKA」静岡県 点群データ（CC BY 4.0）を加工
- 乗り手の体の形 MakeHuman（CC0）
- プログラム three.js（MIT）
- 音楽の音源 MS Basic（MIT。© Frank Wen, Michael Cowgill, S. Christian Collins ほか）、Virtuosity Drums（CC0）、Stargate Sample Pack（CC0）
