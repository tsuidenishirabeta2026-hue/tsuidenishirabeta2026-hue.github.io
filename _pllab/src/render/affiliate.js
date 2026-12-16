// アフィリエイト（Amazonアソシエイト・楽天アフィリエイト）の「関連商品（PR）」枠
//
// 商品はコラムの内容から自動で決める（選手名・球団・選手名鑑など）。リンク先は各ストアの検索結果ページなので、
// 商品の登録や在庫の確認は不要。コラムの前置き情報に products: キーワード/キーワード を書くと、自動の代わりにそれを使う。
// 設定（config/site*.json の affiliate）にIDが入っていて、独自ドメイン（siteUrl）があるときだけ表示する。
import { esc } from '../format.js';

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
  if (c.products?.length) return c.products.slice(0, 4).map((k) => ({ label: k, keyword: k }));
  const items = [];
  const names = namesFromTarget(c.target, teams);
  for (const n of names.length ? names : playerNames) {
    if (items.length >= 2) break;
    items.push({ label: `${n}選手のグッズ`, keyword: `${n} グッズ` });
  }
  const team = teams.find((t) => (c.teams || []).includes(t.team_id));
  if (team) items.push({ label: `${team.short_name}のグッズ・ユニフォーム`, keyword: `${team.name} グッズ` });
  // 10月以降の記事は翌年版の選手名鑑（発売は1〜3月）
  const [y, mo] = (c.date || '').split('-').map(Number);
  if (y) {
    const year = mo >= 10 ? y + 1 : y;
    items.push({ label: `プロ野球選手名鑑 ${year}`, keyword: `プロ野球 選手名鑑 ${year}` });
  }
  if (items.length < 4) items.push({ label: '野球のデータ分析の本', keyword: '野球 データ分析 本' });
  return items.slice(0, 4);
}

/** 「関連商品（PR）」枠のHTML。IDが無ければ空文字 */
export function affiliateBlock(ctx, items, { pageType = 'column' } = {}) {
  const { amazon, rakuten } = affiliateIds(ctx);
  if ((!amazon && !rakuten) || !items.length) return '';
  const rel = 'sponsored nofollow noopener';
  const li = items
    .map((it) => {
      const btns = [
        amazon ? `<a class="aff-btn amazon" href="${esc(amazonUrl(amazon, it.keyword))}" rel="${rel}" data-aff="amazon" data-page-type="${esc(pageType)}">Amazonで見る</a>` : '',
        rakuten ? `<a class="aff-btn rakuten" href="${esc(rakutenUrl(rakuten, it.keyword))}" rel="${rel}" data-aff="rakuten" data-page-type="${esc(pageType)}">楽天で見る</a>` : '',
      ].join('');
      return `<li class="aff-item"><b>${esc(it.label)}</b><span class="aff-btns">${btns}</span></li>`;
    })
    .join('');
  return `<section class="aff" aria-label="関連商品（広告）">
<h2>関連商品 <span class="aff-pr">PR</span></h2>
<ul class="aff-list">${li}</ul>
<p class="small muted">この枠のリンクは広告（アフィリエイト）です。リンク先で購入されると、運営者に紹介料が入ることがあります。リンク先は各ストアの検索結果です。</p>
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
