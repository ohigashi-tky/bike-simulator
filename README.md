# LEAN SIXTY

公道コースやサーキットを走る、ブラウザ用のバイクレースゲーム。いまはマン島の周回コース（60.7km）を収録。
YZF-R1・Ninja H2R・MT-09 SP・CB400SF に乗り、区間または全周のタイムと順位を競う。

- `public/index.html` と `public/a/` の素材だけで動く（ビルド不要）。描画は three.js（WebGL2）
- コースの線形・高低差は OpenStreetMap と Copernicus GLO-30 から作成。木・壁・家・観客・車体は 3D モデル
- 排気音は Web Audio でその場で合成。加速・最高速は各車の公表スペックと実測値に合わせた物理計算
- 選手名・記録は架空で、実在の大会やメーカーとは関係ない

## 公開

https://bike-simulator.pages.dev

Cloudflare Pages にこのリポジトリを接続してあり、`main` への push で自動的に公開される。

- ビルドコマンド: なし
- 公開ディレクトリ: `public`

## 素材

- 地図 © OpenStreetMap contributors（ODbL）
- 地形 Copernicus GLO-30：© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA
- 音楽の音源 MS Basic（MIT。© Frank Wen, Michael Cowgill, S. Christian Collins ほか）、Virtuosity Drums（CC0）、Stargate Sample Pack（CC0）
