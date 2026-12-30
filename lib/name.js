// ランキングの名前：1〜6 文字。アルファベット（大文字にそろえる）・数字・ひらがな・カタカナ・漢字だけ。
// よくない言葉は、書き方のごまかし（カナ・小さい字・伸ばし棒・くり返し・数字の置きかえ）をならしてから調べる。
// 登録のときと、表に出すときの両方で使う。下の一覧に言葉を足すと、もう載っている名前も「RIDER」に変わる（記録と順位はそのまま）
const OKC = /^[A-Z0-9\p{Script=Han}々ぁ-ゖァ-ヺー]{1,6}$/u;

/* 形をそろえる：全角・半角、大文字、アクセント記号 */
export const nameClean = s => typeof s !== 'string' || s.length > 60 ? '' : s.normalize('NFKC').replace(/[À-ɏ]/g, c => c.normalize('NFD').replace(/\p{M}/gu, '')).toUpperCase().normalize('NFC');

/* 3 文字のアルファベット：よくない言葉になる並び（英語と、ローマ字読みの日本語） */
const N3 = new Set(('ASS AZZ ARS FUK FUC FCK FUQ FUX FKU FKN FAG FGT FAP CUM KUM JIZ JZZ SEX SXX XXX TIT TTS NIG NGR NGA NGG KKK KYS DIK DCK COK COC CNT KNT CUN PUS VAG PIS PSS SUC SUK SUX SHT SHZ GAY HOE HOR HRE WTF STD STI JAP JPS GOK GUK CHK KIK KYK WOP ANL ANU RPE RPD POO PEE NAZ NZI SSS HIV AID DIE DED KIL KLL ISI TWT TRD PRN BCH BTC HTL SLT THT WHR DYK MOF MTF OMF PDO PED CLT BJS BJB ' +
  'SNE KSO KUS BKA AHO ERO UNK UNC UNT TNK TNP CNK CNP MNK MNC MKO OPP OPI PAI KTI KTG DBU').split(/\s+/));
/* 数字や別の字を足した 3 文字（FUC1、A55 など） */
const S3 = new Set('ASS AZZ FUK FUC FCK FUX FAG FGT CUM JIZ SEX SXX TIT NIG NGR NGA KKK KYS DIK DCK DIX COK CNT KNT JAP JPS GOK SHT SLT WTF PDO PED NZI HTL ERO UNK CNK CNP TNK TNP MNK MKO'.split(' '));

/* アルファベット：どこに入っていてもだめ／その言葉だけのときだめ（FUKUDA、CANAL、NIGEL、NAZIR などの名前は通す） */
const EN = /FU+CK|F[VX]C?K|FUK+(?![KYAIUEO])|FUKER|FUKIN(G|$)|FUC(?!H)|PHU[CK]|^\d*SH+[IY]+T(?!T?[AOSEI])|OH?SHIT(?![AOSEI])|BULSHI|CUNT|KUNT|COCK|(?<!RI)D[IY]CK|DIKK|PUS+Y|PENI[SZ]|VAGIN|(?<![CB])ANAL(?![OYI])|(?<![JMRCD])ANUS|B[IY]+T?CH(?![OI])|WHORE|HOOKER|SLUT|(?<![GDCT])RAP(E(?!Z)|IS[TM])|NIGG|^NIGA[SZH]?$|FAG+[OI]|FAGS|PORN|HENTA|BOO+BS?|TIT[SZT]|MILF|DILDO|ORGAS|JI[ZS]+M?$|SPERM|SEMEN|HITLE|NAZI(?![RMAFHL])|RETARD|CHINK|GOOK|^KIKE(?!N|D)|LESBO|MOLEST|INCEST|(?<![SE])SEX|BUTTHO|ASSHO|CLIT|SCROT|SUICID|KKK|OPPAI|PAIPAI|PAIZU|ONANI|SEKKU|SEKUS|KINTAM|CHI?NPO|CHI?NCHI|CHINCO|KICHIG|KITIGA|GAIJI(?!N)|REIPU|YARICH|YARITI|YARIMN|LOLIC|KOROSU(?!K)|KOROSE|SINEYO|EROI(?!C)|1488|4545|114514/;
const EN0 = /^(O?MA+NK?KO+|O?CHI+N?NKO+|O?TI+NKO+|TI+NPO+|O?UNKO+|UNCHI+|UNTI+|OMANK|KUSO+|KUSOY|BAKA+|BA+KA|AHO+|BUSU|DEBU|HAGE|KIMOI|UZAI|KASU|FERA|ERO|PEDO|PEDOS|SPIC|GAY|GAYS|HOMO|DIE|KILL|ISIS|TERROR|CUMS?|PISS|ARSE|ASSES|STFU|LOLI|POOP)$/;

/* 日本語（ならした形：ひらがな・大きい字） */
const JA = /お?まんこ(?!う)|(?<!ぱ)ちんこ|ちんぽ|ちんぼ|ちんちん|ちんか[すつ]|まんじる|まんか[すつ]|まんげ$|ちんげ$|きんたま|たまきん|うんこ(?![くつ])|うんち(?![くつ])|おしつこ|せつくす|せくす|えつち(?![やゆよ])|おなに|おなほ|しこしこ|しこつて|ふえら(?!ー?り)|くんに(?![やし])|ぱいずり|ぱいぱい|おつぱい|おぱい|ちくび|ぼつき|せいえき|れいぷ|ろりこん|しよたこん|ぺにす|ばぎな|ゔあぎな|くりとり|あなる|けつあな|けつのあな|へんたい|やりまん|やりちん|やりもく|^(くそ)?びつち(?!ゆ)|でりへる|せふれ|はめどり|はめはめ|なかだし|がんしや|きよこん|どうてい|しよじよ|しおふき|すかとろ|おめこ|^(くそ)?がいじ(?![んゆ])|きちがい|きちかい|^めくら(?!ま)|つんぼ|びつこ|^かたわ(?![られ])|しなじん|なちす|てろり|ころす(?![けえ])|ころせ|しねよ|しねや|しねばか|^くそ[がやばじぶご]|くたばれ|ぱぱかつ|^えんこう$|ふうぞく|てこき|ごつくん|いくいく|きもい(?!り)|^うざい|うんえい|かんりにん|かんりしや|^こうしき/;
const JA0 = /^(しね|しねしね|ころし|ばか|あほ|かす|ごみ|くず|ぶす|でぶ|はげ|くそ|うんぴ|げろ|げろげろ|えろ|えろ[いすさげじまおほどみき](?![かざず]).*|どえろ|ろり|てろ|にがー?|ちよん|ちよんこ|えた|ひにん|ちかん|れず|ほも|おかま|まんまん|うそこ|まそこ|ちそこ|ちそぽ|しつこ|いんぽ|てまん|たひね|さりん|らぶほ|きも|うざ)$/;
/* 漢字と、かな・漢字・英字・数字のまぜ書き */
const KJ = /死ね|氏ね|逝ね|市ね|タヒ[ねネ]|殺[すせしさ害人]|自殺|虐殺|惨殺|射殺|射精|精液|精子|陰[茎部毛嚢唇核]|女陰|膣|肛門|亀頭|包茎|早漏|遅漏|巨根|巨乳|貧乳|爆乳|乳首|乳輪|乳房|勃起|性[器交欲奴病]|性行為|性癖|自慰|淫|猥褻|痴[漢女]|強姦|輪姦|売春|買春|援交|盗撮|露出[狂魔]|童貞|処女|中出[しシ]|顔射|潮吹|風俗|変態|金玉|玉金|糞|尿|屎|[小大]便|排泄|珍[子歩宝棒庫古こコぽポ]|チン[子歩棒毛庫]|ちん[子歩棒毛庫]|[まマ][んンN][子個庫コこ娘毛汁湖C5五]|[万萬漫慢満][個庫湖子コこ5五](?<!満子)|[まマ][〇口ロ0O][こコ子]|[ちチ][〇口ロ0O][こコ子ぽポ]|[うウ][〇口0O][こコちチ]|(?<![ぱパ])[ちチ][んンN][こコ5五Cぽポ]|(?<![ぱパ])[ちチ]ソ[こコぽポ]|[まマ]ソ[こコ]|[うウ]ソコ|[うウ][んンN][こコ5五](?![くクつツ])|ウ[ンソ]チ(?!ク)|ニガー|支那|鮮人|穢多|非人|土人|部落民|気[違狂]い?|基地外|池沼|障害者|知障|身障|白痴|朝鮮|在日|麻原彰|尊師|殺人鬼|強盗|放火魔|テロ(?![ワッー])|覚醒剤|大麻|麻薬|創価|統一教会|運営|公式|管理[人者]|関係者|開発者|ヒトラ|ナチ[スズ]|ハメ(撮|ド[リり])|[どド]?^エロ(?!イ[ーカザズ])|[どド]エロ|エロ[神王本画動漫]|レイプ|セフレ|ラブホ|包皮|恥垢|チンカ[スす]|マンカ[スす]|セッ?クス|オッ?パイ/;
/* 公式の人のふり */
const IM = /^(ADMIN|ADMINI|STAFF|OFFICI|LEAN60|LEANSI|LEANSX|SUPPOR|MODERA)\d*$/;

/* かなとまざったローマ字を、かなに */
const RO = [[/MAN/g, 'まん'], [/CHIN|TIN/g, 'ちん'], [/UN/g, 'うん'], [/[KC]O/g, 'こ'], [/PO/g, 'ぽ'], [/BO/g, 'ぼ'], [/CHI|TI/g, 'ち'], [/MA/g, 'ま'], [/U/g, 'う'], [/[NM]/g, 'ん']];
/* 数字や記号に近い字を、アルファベットへ */
const LE = { 0: 'O', 1: 'I', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B', 9: 'G' };
/* かなをならす：カナ→かな、小さい字→大きい字、伸ばし棒を取る */
const SM = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ', ゕ: 'か', ゖ: 'け' };
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/ヴ/g, 'ゔ');
const big = s => s.replace(/[ぁぃぅぇぉっゃゅょゎゕゖ]/g, c => SM[c]);
const rep = s => s.replace(/(.)\1+/gu, '$1');

/* ならすと、よくない言葉に見えてしまう、ふつうの名前 */
const FINE = new Set(['ブース', 'デーブ', 'ローリー', 'シーネ', 'ハーゲ', 'カース', 'ハーゲン']);

function bad(n) {
  if (FINE.has(n)) return false;
  if (/^[A-Z]{3}$/.test(n)) return N3.has(n);
  if (IM.test(n) || KJ.test(n)) return true;
  if (/[A-Z0-9]/.test(n)) {
    const L = n.replace(/[0-9]/g, c => LE[c]), D = n.replace(/[0-9]/g, '');
    for (const v of [n, L, D, rep(n), rep(L)]) if (v && (EN.test(v) || EN0.test(v))) return true;
    if (/[0-9]/.test(n) && (S3.has(D) || S3.has(L))) return true;
  }
  if (/[ぁ-ゖァ-ヺ]/.test(n)) {
    const a = hira(n), b = RO.reduce((q, [x, y]) => q.replace(x, y), a.replace(/ー/g, '')), c = b.replace(/[ぁぃぅぇぉ]/g, '');
    const V = [a, b, c, b.replace(/[0-9A-Z]/g, ''), b.replace(/[5五]/g, 'こ'), b.replace(/[子個庫]/g, 'こ')].map(big);
    for (const v of V.concat(V.map(rep))) if (v && (JA.test(v) || JA0.test(v))) return true;
  }
  return false;
}

const MEMO = new Map();
/* その名前を使ってよいか */
export function nameOk(n) {
  if (typeof n !== 'string' || !OKC.test(n) || [...n].length > 6 || /^ー+$/.test(n) || n !== nameClean(n)) return false;
  let r = MEMO.get(n); if (r === undefined) { r = !bad(n); if (MEMO.size > 5000) MEMO.clear(); MEMO.set(n, r); } return r;
}
/* 表に出す名前：いまの決まりで使えない名前は、RIDER と出す */
export const nameShow = n => nameOk(n) ? n : 'RIDER';
