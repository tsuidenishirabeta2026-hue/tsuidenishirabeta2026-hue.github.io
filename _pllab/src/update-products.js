// コラムの「関連商品（PR）」に出す商品を楽天市場から取得して保存する（data/store/products.json）
//
//   RAKUTEN_APP_ID=... RAKUTEN_ACCESS_KEY=... node src/update-products.js
//
// - 取得する商品はコラムの内容から自動で決まる（render/affiliate.js の columnProducts）
// - アプリID・アクセスキーが無いときは何もしない（終了コード 0）。
//   取得に失敗した商品は前回の内容を残す。すべて失敗したときは終了コード 2
// - 成績データの更新とは独立しており、失敗してもサイトの他の部分には影響しない
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { readJson, writeJsonAtomic, redact } from './store.js';
import { LEAGUE } from './league.js';
import { loadColumns } from './render/page-columns.js';
import { columnProducts } from './render/affiliate.js';
import { searchItems, pickItem } from './rakuten.js';

const REFRESH_HOURS = 20; // これより新しい商品は取り直さない
const MAX_REQUESTS = 150; // 1回の実行で送る検索の上限
const WAIT_MS = 1100; // 検索の間隔（1秒に1回まで）

/** すべてのコラムから、検索する商品（キーワード）の一覧を作る（重複なし） */
export async function wantedProducts(config) {
  const store = await readJson(join(config.storeDir, 'current.json'));
  const seasons = store ? Object.keys(store.data.seasons).sort() : [];
  const players = new Map((seasons.length ? store.data.seasons[seasons.at(-1)].players : []).map((p) => [p.player_id, p.name]));
  const out = new Map();
  for (const c of await loadColumns(config.columnsDir)) {
    const playerNames = c.players.map((id) => players.get(id)).filter(Boolean);
    for (const it of columnProducts(c, { teams: LEAGUE.teams, playerNames })) if (!out.has(it.keyword)) out.set(it.keyword, it);
  }
  return [...out.values()];
}

export async function updateProducts({ config = loadConfig(), env = process.env, fetchImpl = fetch, now = () => new Date(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  const appId = (env.RAKUTEN_APP_ID || '').trim();
  const accessKey = (env.RAKUTEN_ACCESS_KEY || '').trim();
  if (!appId || !accessKey) {
    log('楽天のアプリID・アクセスキーが未設定のため、関連商品の取得をスキップしました');
    return { code: 0, skipped: true };
  }
  const file = join(config.storeDir, 'products.json');
  const prev = (await readJson(file)) || { items: {} };
  const wanted = await wantedProducts(config);
  const items = {};
  for (const w of wanted) if (prev.items?.[w.keyword]) items[w.keyword] = prev.items[w.keyword];
  const referer = config.siteUrl ? `${config.siteUrl.replace(/\/+$/, '')}/` : '';
  let ok = 0;
  let failed = 0;
  let sent = 0;
  const errors = [];
  for (const w of wanted) {
    const old = items[w.keyword];
    if (old && now() - new Date(old.fetched_at) < REFRESH_HOURS * 3600 * 1000) continue;
    if (sent >= MAX_REQUESTS) break;
    if (sent) await wait(WAIT_MS);
    sent++;
    try {
      const found = await searchItems({ appId, accessKey, affiliateId: config.affiliate?.rakutenId || '', keyword: w.keyword, referer, fetchImpl });
      const best = pickItem(found, w.match);
      const fetched_at = now().toISOString();
      items[w.keyword] = best ? { ...best, fetched_at } : { none: true, fetched_at };
      ok++;
    } catch (e) {
      failed++;
      if (errors.length < 3) errors.push(redact(`${w.keyword}: ${e.message}`, [appId, accessKey]));
    }
  }
  await writeJsonAtomic(file, { updated_at: now().toISOString(), items });
  const shown = Object.values(items).filter((x) => !x.none).length;
  log(`関連商品: 検索 ${sent}件（成功 ${ok}・失敗 ${failed}）、表示できる商品 ${shown}/${wanted.length}件`);
  for (const e of errors) log(`  失敗: ${e}`);
  return { code: sent > 0 && ok === 0 ? 2 : 0, sent, ok, failed, errors };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  updateProducts().then(
    (r) => process.exit(r.code),
    (e) => {
      console.error(e);
      process.exit(2);
    },
  );
}
