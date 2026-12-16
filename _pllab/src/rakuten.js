// 楽天市場の商品検索API（楽天ウェブサービス、2026年の新しい方式）
//
// - 送り先: openapi.rakuten.co.jp。アプリID（applicationId）とアクセスキー（accessKey）の両方が必要
// - アプリに登録した「許可するWebサイト」と照合されるため、Referer / Origin にサイトのURLを付ける
// - 応答の形は版によって少しずつ違うため、旧来の形（Items[].Item）と新しい形（Items[]）の両方を読む
export const RAKUTEN_ENDPOINT = 'https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260401';

const pick = (x) => (x && typeof x === 'object' && 'Item' in x ? x.Item : x);

function firstImage(list) {
  if (!Array.isArray(list) || !list.length) return '';
  const v = list[0];
  return (typeof v === 'string' ? v : v?.imageUrl) || '';
}

/** 一覧の画像（128px）を、カード用の大きさに差し替える */
export function upsizeImage(url, size = 300) {
  if (!/^https:\/\/[a-z0-9.-]+\.rakuten\.co\.jp\//.test(url || '')) return '';
  if (/[?&]_ex=\d+x\d+/.test(url)) return url.replace(/_ex=\d+x\d+/, `_ex=${size}x${size}`);
  return `${url}${url.includes('?') ? '&' : '?'}_ex=${size}x${size}`;
}

/** 応答の JSON から商品の一覧を取り出す */
export function normalizeItems(json) {
  const arr = json?.Items || json?.items || [];
  return arr.map(pick).filter(Boolean).map((it) => ({
    name: String(it.itemName || '').trim(),
    price: Number(it.itemPrice) || 0,
    itemUrl: String(it.itemUrl || ''),
    affiliateUrl: String(it.affiliateUrl || ''),
    image: upsizeImage(firstImage(it.mediumImageUrls) || firstImage(it.smallImageUrls)),
    reviewAverage: Number(it.reviewAverage) || 0,
    reviewCount: Number(it.reviewCount) || 0,
    shop: String(it.shopName || ''),
    available: it.availability === undefined ? true : Number(it.availability) !== 0,
  }));
}

/**
 * 表示する1品を選ぶ。検索の上位（関連の強い順）のうち、写真・値段があり、
 * 商品名に match（選手名・球団名・年など）を含むものから、レビュー件数が最も多いもの。
 */
export function pickItem(items, match = '') {
  const ok = items.filter((i) => i.name && i.price > 0 && i.image && i.available && /^https:\/\//.test(i.affiliateUrl || i.itemUrl));
  const hit = ok.filter((i) => !match || i.name.includes(match)).slice(0, 5);
  if (!hit.length) return null;
  return hit.reduce((a, b) => (b.reviewCount > a.reviewCount ? b : a));
}

/** 商品ページへのアフィリエイトリンク。API が付けたリンクがあればそれを使い、無ければIDで包む */
export function itemLink(item, rakutenId) {
  const u = item.affiliateUrl || item.itemUrl;
  if (/^https:\/\/hb\.afl\.rakuten\.co\.jp\//.test(u) || /[?&]rafcid=/.test(u)) return u;
  if (!rakutenId) return u;
  return `https://hb.afl.rakuten.co.jp/hgc/${rakutenId}/?pc=${encodeURIComponent(u)}&m=${encodeURIComponent(u)}`;
}

function errorMessage(json, status) {
  const e = json?.errors || json;
  return `${status} ${e?.errorMessage || e?.error_description || e?.error || ''}`.trim();
}

/**
 * キーワードで検索する。条件の指定が受け付けられない（400）場合は、最小限の条件でもう一度試す。
 * 戻り値は normalizeItems の形。失敗時は Error（メッセージにキーは含めない）
 */
export async function searchItems({ appId, accessKey, affiliateId = '', keyword, referer = '', fetchImpl = fetch, endpoint = RAKUTEN_ENDPOINT }) {
  const full = { format: 'json', formatVersion: '2', keyword, hits: '10', imageFlag: '1', availability: '1', ...(affiliateId ? { affiliateId } : {}) };
  const minimal = { format: 'json', keyword, ...(affiliateId ? { affiliateId } : {}) };
  let last = '';
  for (const params of [full, minimal]) {
    const q = new URLSearchParams({ applicationId: appId, accessKey, ...params });
    const headers = { Accept: 'application/json' };
    if (referer) {
      headers.Referer = referer;
      headers.Origin = new URL(referer).origin;
    }
    const res = await fetchImpl(`${endpoint}?${q}`, { headers });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (res.ok && json && !json.errors) return normalizeItems(json);
    last = errorMessage(json, res.status);
    if (res.status !== 400) break;
  }
  throw new Error(`楽天の商品検索に失敗しました: ${last}`);
}
