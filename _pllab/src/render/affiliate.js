// アフィリエイト（Amazonアソシエイト・楽天アフィリエイト）の「関連商品（PR）」枠
//
// 商品はコラムの内容から自動で決める（選手名・球団・選手名鑑など）。リンク先は各ストアの検索結果ページなので、
// 商品の登録や在庫の確認は不要。コラムの前置き情報に products: キーワード/キーワード を書くと、自動の代わりにそれを使う。
// 設定（config/site*.json の affiliate）にIDが入っていて、独自ドメイン（siteUrl）があるときだけ表示する。
import { esc, dateJa } from '../format.js';
import { itemLink } from '../rakuten.js';

const AMAZON_TAG_RE = /^[A-Za-z0-9_-]{1,60}-2[0-9]$/; // 例: xxxx-22
const RAKUTEN_ID_RE = /^[0-9a-f]{8}\.[0-9a-f]{8}\.[0-9a-f]{8}\.[0-9a-f]{8}$/i; // 例: 1a2b3c4d.5e6f7a8b.1a2b3c4d.5e6f7a8b

/** 使えるIDだけを返す（不正な値や独自ドメインが無いときは空） */
export function affiliateIds(ctx) {
  const a = ctx.affiliate || {};
  if (!ctx.siteUrl) return { amazon: '', rakuten: '' };
  return {
    amazon: AMAZON_TAG_RE.test(a.amazonTag || '') ? a.amazonTag : '',
    rakuten: RAKUTEN_ID_RE.test(a.rakutenId || '') ? a.rakutenId : '',
  };
}

export function amazonUrl(tag, keyword) {
  return `https://www.amazon.co.jp/s?k=${encodeURIComponent(keyword)}&tag=${encodeURIComponent(tag)}`;
}

export function rakutenUrl(id, keyword) {
  const target = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(keyword)}/`;
  return `https://hb.afl.rakuten.co.jp/hgc/${id}/?pc=${encodeURIComponent(target)}&m=${encodeURIComponent(target)}`;
}

/** コラムの「対象: 〇〇（投手）…」の行から選手名を取り出す */
export function namesFromTarget(target, teams = []) {
  let s = (target || '').trim();
  for (const t of teams) if (t.name && s.startsWith(t.name)) s = s.slice(t.name.length).trim();
  const out = [];
  for (const m of s.matchAll(/([^\s（）]+?)（([^）]*)）/g)) {
    if (!/投手|捕手|野手|打者/.test(m[2])) continue; // 「現役ドラフト（12月9日）」などは選手名ではない
    const n = m[1].replace(/^[・、]+/, '');
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/** コラム1本分の商品（ラベルと検索キーワード）。最大4件 */
export function columnProducts(c, { teams = [], playerNames = [] } = {}) {
  if (c.products?.length) return c.products.slice(0, 4).map((k) => ({ kind: 'custom', label: k, keyword: k, match: '' }));
  const items = [];
  const names = namesFromTarget(c.target, teams);
  for (const n of names.length ? names : playerNames) {
    if (items.length >= 2) break;
    items.push({ kind: 'player', name: n, label: `${n}選手のグッズ`, keyword: `${n} グッズ`, match: n.replace(/^.*・/, '') });
  }
  const team = teams.find((t) => (c.teams || []).includes(t.team_id));
  if (team) items.push({ kind: 'team', label: `${team.short_name}のグッズ・ユニフォーム`, keyword: `${team.name} グッズ`, match: team.short_name });
  // 10月以降の記事は翌年版の選手名鑑（発売は1〜3月）
  const [y, mo] = (c.date || '').split('-').map(Number);
  if (y) {
    const year = mo >= 10 ? y + 1 : y;
    items.push({ kind: 'book', label: `プロ野球選手名鑑 ${year}`, keyword: `プロ野球 選手名鑑 ${year}`, match: String(year) });
  }
  if (items.length < 4) items.push({ kind: 'book', label: '野球のデータ分析の本', keyword: '野球 データ分析 本', match: '' });
  return items.slice(0, 4);
}

/** 商品名の先頭の【送料無料】などの飾りを外す */
export function cleanName(name, max = 60) {
  let n = String(name || '').replace(/^(\s*[【［\[][^】］\]]*[】］\]]\s*)+/, '').trim() || String(name || '');
  if (n.length > max) n = `${n.slice(0, max)}…`;
  return n;
}

const yen = (n) => `${Number(n).toLocaleString('ja-JP')}円`;

/** 「関連商品（PR）」枠のHTML。IDが無ければ空文字。ctx.products に取得済みの商品があれば写真つきのカードにする */
export function affiliateBlock(ctx, items, { pageType = 'column' } = {}) {
  const { amazon, rakuten } = affiliateIds(ctx);
  if ((!amazon && !rakuten) || !items.length) return '';
  const rel = 'sponsored nofollow noopener';
  const store = (ctx.products && ctx.products.items) || {};
  let dates = [];
  const btn = (kind, href, text) => `<a class="aff-btn ${kind}" href="${esc(href)}" rel="${rel}" data-aff="${kind}" data-page-type="${esc(pageType)}">${text}</a>`;
  const li = items
    .map((it) => {
      const p = rakuten ? store[it.keyword] : null;
      if (p && p.name && p.image && (p.affiliateUrl || p.itemUrl)) {
        dates.push(p.fetched_at);
        const href = itemLink(p, rakuten);
        const stars = p.reviewCount > 0 ? `<span class="aff-review"><span aria-hidden="true">★</span>${esc(p.reviewAverage.toFixed(1))}<span class="muted">（${esc(p.reviewCount.toLocaleString('ja-JP'))}件）</span></span>` : '';
        return `<li class="aff-item card">
<span class="aff-kicker">${esc(it.label)}</span>
<a class="aff-img" href="${esc(href)}" rel="${rel}" data-aff="rakuten" data-page-type="${esc(pageType)}" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" width="300" height="300" loading="lazy" decoding="async"></a>
<a class="aff-name" href="${esc(href)}" rel="${rel}" data-aff="rakuten" data-page-type="${esc(pageType)}">${esc(cleanName(p.name))}</a>
<span class="aff-meta"><span class="aff-price">${esc(yen(p.price))}</span>${stars}</span>
<span class="aff-btns">${btn('rakuten', href, '楽天で見る')}${amazon ? btn('amazon', amazonUrl(amazon, it.keyword), 'Amazonで探す') : ''}</span>
</li>`;
      }
      return `<li class="aff-item"><span class="aff-kicker">${esc(it.label)}</span><span class="aff-btns">${rakuten ? btn('rakuten', rakutenUrl(rakuten, it.keyword), '楽天で見る') : ''}${amazon ? btn('amazon', amazonUrl(amazon, it.keyword), 'Amazonで見る') : ''}</span></li>`;
    })
    .join('\n');
  const player = items.find((i) => i.kind === 'player');
  const heading = player ? `${esc(player.name)}選手を応援するなら` : 'この記事に関連するアイテム';
  dates = dates.filter(Boolean).sort();
  const asOf = dates.length ? `価格・在庫は ${esc(dateJa(dates[0].slice(0, 10)))} 時点の楽天市場の情報です。最新の情報はリンク先でご確認ください。` : '';
  return `<section class="aff" aria-label="関連商品（広告）">
<h2>${heading} <span class="aff-pr">PR</span></h2>
<ul class="aff-list${dates.length ? ' has-cards' : ''}">${li}</ul>
<p class="small muted">この枠のリンクは広告（アフィリエイト）です。リンク先で購入されると、運営者に紹介料が入ることがあります。${asOf}${dates.length ? ' <a href="https://webservice.rakuten.co.jp/" rel="noopener">Supported by Rakuten Developers</a>' : ''}</p>
</section>`;
}

/** フッターに出す表記（Amazonアソシエイトの規約で必要な一文を含む） */
export function affiliateFooterNote(ctx) {
  const { amazon, rakuten } = affiliateIds(ctx);
  const parts = [];
  if (amazon) parts.push('Amazonのアソシエイトとして、当サイトは適格販売により収入を得ています。');
  if (rakuten) parts.push('当サイトは楽天アフィリエイトを利用しています。');
  return parts.join('');
}
