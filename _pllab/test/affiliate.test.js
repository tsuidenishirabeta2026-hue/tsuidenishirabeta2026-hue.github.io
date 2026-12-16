import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';
import { runBuild } from '../src/build.js';
import { affiliateIds, affiliateBlock, columnProducts, namesFromTarget, amazonUrl, rakutenUrl } from '../src/render/affiliate.js';

const TEAMS = [
  { team_id: 'E', name: '東北楽天ゴールデンイーグルス', short_name: '楽天' },
  { team_id: 'H', name: '福岡ソフトバンクホークス', short_name: 'ソフトバンク' },
];
const RID = '1a2b3c4d.5e6f7a8b.1a2b3c4d.5e6f7a8b';

test('アフィリエイトID: 正しい形式で、独自ドメインがあるときだけ使う', () => {
  const ok = { siteUrl: 'https://example.com', affiliate: { amazonTag: 'labo-22', rakutenId: RID } };
  assert.deepEqual(affiliateIds(ok), { amazon: 'labo-22', rakuten: RID });
  assert.deepEqual(affiliateIds({ ...ok, siteUrl: '' }), { amazon: '', rakuten: '' });
  assert.deepEqual(affiliateIds({ ...ok, affiliate: { amazonTag: 'x"><script>-22', rakutenId: 'abc' } }), { amazon: '', rakuten: '' });
  assert.equal(affiliateBlock({ siteUrl: 'https://example.com', affiliate: {} }, [{ label: 'a', keyword: 'a' }]), '');
});

test('リンク: 検索キーワードをエンコードし、IDを付ける', () => {
  assert.equal(amazonUrl('labo-22', '甲斐拓也 グッズ'), 'https://www.amazon.co.jp/s?k=%E7%94%B2%E6%96%90%E6%8B%93%E4%B9%9F%20%E3%82%B0%E3%83%83%E3%82%BA&tag=labo-22');
  const r = rakutenUrl(RID, 'a b');
  assert.match(r, /^https:\/\/hb\.afl\.rakuten\.co\.jp\/hgc\/1a2b3c4d\.5e6f7a8b\.1a2b3c4d\.5e6f7a8b\/\?pc=/);
  assert.equal(decodeURIComponent(new URL(r).searchParams.get('pc')), 'https://search.rakuten.co.jp/search/mall/a b/');
});

test('対象の行から選手名を取り出す', () => {
  assert.deepEqual(namesFromTarget('甲斐拓也（捕手）　巨人 → 楽天', TEAMS), ['甲斐拓也']);
  assert.deepEqual(namesFromTarget('東北楽天ゴールデンイーグルス 浅村栄斗（内野手・背番号3）', TEAMS), ['浅村栄斗']);
  assert.deepEqual(namesFromTarget('大津亮介（投手）・松本晴（投手）　ソフトバンク', TEAMS), ['大津亮介', '松本晴']);
  assert.deepEqual(namesFromTarget('リバン・モイネロ（投手）　ソフトバンク', TEAMS), ['リバン・モイネロ']);
  assert.deepEqual(namesFromTarget('現役ドラフト（2026年12月9日）でパ・リーグ6球団に来た選手・出た選手', TEAMS), []);
});

test('商品の自動選択: 選手・球団・翌年の選手名鑑。products の指定があればそれを使う', () => {
  const c = { date: '2026-12-14', teams: ['E'], target: '甲斐拓也（捕手）　巨人 → 楽天', products: [] };
  assert.deepEqual(columnProducts(c, { teams: TEAMS }).map((x) => x.keyword), [
    '甲斐拓也 グッズ', '東北楽天ゴールデンイーグルス グッズ', 'プロ野球 選手名鑑 2027', '野球 データ分析 本',
  ]);
  assert.equal(columnProducts({ ...c, date: '2026-05-01' }, { teams: TEAMS })[2].keyword, 'プロ野球 選手名鑑 2026');
  assert.deepEqual(columnProducts({ ...c, target: '' }, { teams: TEAMS, playerNames: ['近藤健介'] })[0].keyword, '近藤健介 グッズ');
  assert.deepEqual(columnProducts({ ...c, products: ['双眼鏡', '応援バット'] }, { teams: TEAMS }).map((x) => x.keyword), ['双眼鏡', '応援バット']);
  assert.deepEqual(columnProducts(c, { teams: TEAMS }).map((x) => x.match), ['甲斐拓也', '楽天', '2027', '']);
});

test('ビルド: IDを入れたときだけ、コラムに関連商品・フッターとプライバシーポリシーに表記', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'pllab-aff-'));
  const base = loadConfig();
  const config = { ...base, outDir: join(tmp, 'on'), siteUrl: 'https://example.com', affiliate: { amazonTag: 'labo-22', rakutenId: RID } };
  await runBuild({ config });
  const f = (await readdir(join(config.outDir, 'columns'))).find((x) => x !== 'index.html');
  const col = await readFile(join(config.outDir, 'columns', f), 'utf8');
  assert.match(col, /<span class="aff-pr">PR<\/span><\/h2>/);
  assert.match(col, /rel="sponsored nofollow noopener"/);
  assert.match(col, /tag=labo-22/);
  assert.match(col, /hb\.afl\.rakuten\.co\.jp/);
  assert.match(col, /Amazonのアソシエイトとして、当サイトは適格販売により収入を得ています。/);
  const pr = await readFile(join(config.outDir, 'privacy.html'), 'utf8');
  assert.match(pr, /<h2>アフィリエイト<\/h2>/);
  assert.match(pr, /楽天アフィリエイト/);

  const config2 = { ...base, outDir: join(tmp, 'off'), siteUrl: 'https://example.com', affiliate: { amazonTag: '', rakutenId: RID } };
  await runBuild({ config: config2 });
  const col2 = await readFile(join(config2.outDir, 'columns', f), 'utf8');
  assert.doesNotMatch(col2, /amazon\.co\.jp/);
  assert.match(col2, /楽天で見る/);
  assert.doesNotMatch(col2, /アソシエイト/);

  const config3 = { ...base, outDir: join(tmp, 'none'), affiliate: {} };
  await runBuild({ config: config3 });
  const col3 = await readFile(join(config3.outDir, 'columns', f), 'utf8');
  assert.doesNotMatch(col3, /class="aff"/);
  assert.doesNotMatch(await readFile(join(config3.outDir, 'privacy.html'), 'utf8'), /アフィリエイト/);
});

// ---- 楽天の商品検索（写真つきのカード） ----
import { normalizeItems, pickItem, itemLink, searchItems, upsizeImage } from '../src/rakuten.js';
import { updateProducts } from '../src/update-products.js';
import { cleanName } from '../src/render/affiliate.js';
import { mkdir, writeFile } from 'node:fs/promises';

const ITEM = (o = {}) => ({ itemName: '【送料無料】プロ野球選手名鑑 2027', itemPrice: 1210, itemUrl: 'https://item.rakuten.co.jp/shop/a/', affiliateUrl: 'https://hb.afl.rakuten.co.jp/hgc/x/?pc=a', mediumImageUrls: ['https://thumbnail.image.rakuten.co.jp/@0_mall/a.jpg?_ex=128x128'], reviewAverage: 4.5, reviewCount: 10, shopName: '本の店', availability: 1, ...o });

test('楽天の応答: 旧来の形と新しい形の両方を読み、画像を大きくする', () => {
  const a = normalizeItems({ Items: [{ Item: ITEM() }] });
  const b = normalizeItems({ Items: [ITEM({ mediumImageUrls: [{ imageUrl: 'https://thumbnail.image.rakuten.co.jp/@0_mall/a.jpg?_ex=128x128' }] })] });
  assert.equal(a[0].image, 'https://thumbnail.image.rakuten.co.jp/@0_mall/a.jpg?_ex=300x300');
  assert.deepEqual(a, b);
  assert.equal(a[0].price, 1210);
  assert.equal(upsizeImage('https://evil.example.com/a.jpg'), '');
});

test('表示する1品: 名前に含むべき語・写真・値段があり、上位5件のうちレビュー件数が最多', () => {
  const items = normalizeItems({ Items: [
    ITEM({ itemName: '名鑑 2026', reviewCount: 999 }),
    ITEM({ reviewCount: 3 }),
    ITEM({ itemName: 'プロ野球選手名鑑 2027 特装版', reviewCount: 50 }),
    ITEM({ itemName: '2027 画像なし', mediumImageUrls: [], reviewCount: 9999 }),
  ] });
  assert.equal(pickItem(items, '2027').name, 'プロ野球選手名鑑 2027 特装版');
  assert.equal(pickItem(items, '存在しない'), null);
  assert.equal(cleanName('【送料無料】【ポイント】 プロ野球選手名鑑'), 'プロ野球選手名鑑');
});

test('商品リンク: API が付けたアフィリエイトリンクを使い、無ければIDで包む', () => {
  assert.equal(itemLink({ affiliateUrl: 'https://hb.afl.rakuten.co.jp/hgc/x/?pc=a', itemUrl: 'https://item.rakuten.co.jp/s/a/' }, RID), 'https://hb.afl.rakuten.co.jp/hgc/x/?pc=a');
  assert.equal(itemLink({ itemUrl: 'https://item.rakuten.co.jp/s/a/?rafcid=1' }, RID), 'https://item.rakuten.co.jp/s/a/?rafcid=1');
  assert.match(itemLink({ itemUrl: 'https://item.rakuten.co.jp/s/a/' }, RID), /^https:\/\/hb\.afl\.rakuten\.co\.jp\/hgc\/1a2b3c4d/);
});

test('検索: アプリID・アクセスキー・Referer を付け、条件が通らない（400）ときは最小限の条件で再試行', async () => {
  const calls = [];
  const fetchImpl = async (url, opt) => {
    calls.push({ url: new URL(url), opt });
    if (calls.length === 1) return { ok: false, status: 400, json: async () => ({ errors: { errorCode: 400, errorMessage: 'bad hits' } }) };
    return { ok: true, status: 200, json: async () => ({ Items: [ITEM()] }) };
  };
  const r = await searchItems({ appId: 'APP', accessKey: 'KEY', affiliateId: RID, keyword: '選手名鑑', referer: 'https://example.com/', fetchImpl });
  assert.equal(r.length, 1);
  assert.equal(calls[0].url.searchParams.get('applicationId'), 'APP');
  assert.equal(calls[0].url.searchParams.get('accessKey'), 'KEY');
  assert.equal(calls[0].url.searchParams.get('hits'), '10');
  assert.equal(calls[1].url.searchParams.get('hits'), null);
  assert.equal(calls[0].opt.headers.Referer, 'https://example.com/');
  const bad = async () => ({ ok: false, status: 403, json: async () => ({ errors: { errorCode: 403, errorMessage: 'Invalid Access Key' } }) });
  await assert.rejects(searchItems({ appId: 'A', accessKey: 'K', keyword: 'x', fetchImpl: bad }), /403 Invalid Access Key/);
});

test('商品の取得と保存 → ビルドで写真つきのカード（キー未設定なら何もしない）', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'pllab-prod-'));
  const base = loadConfig();
  const storeDir = join(tmp, 'store');
  await mkdir(storeDir, { recursive: true });
  await cp(join(base.storeDir, 'current.json'), join(storeDir, 'current.json'));
  await cp(join(base.storeDir, 'status.json'), join(storeDir, 'status.json')).catch(() => {});
  const colDir = join(tmp, 'cols');
  await mkdir(colDir, { recursive: true });
  await writeFile(join(colDir, 'a.md'), '---\nslug: a\ntitle: A\ndate: 2026-12-01\nteams: H\n---\n# A\n\n対象: 近藤健介（外野手）　ソフトバンク\n\n本文');
  const config = { ...base, storeDir, columnsDir: colDir, outDir: join(tmp, 'out'), siteUrl: 'https://example.com', affiliate: { amazonTag: 'labo-22', rakutenId: RID } };
  const logs = [];
  const skip = await updateProducts({ config, env: {}, log: (m) => logs.push(m) });
  assert.equal(skip.skipped, true);
  const fetchImpl = async (url) => {
    const k = new URL(url).searchParams.get('keyword');
    if (k.includes('データ分析')) return { ok: false, status: 500, json: async () => ({}) };
    const name = k.includes('近藤') ? '近藤健介 フェイスタオル' : k.includes('ソフトバンク') ? 'ソフトバンク ユニフォーム' : 'プロ野球選手名鑑 2027';
    return { ok: true, status: 200, json: async () => ({ Items: [ITEM({ itemName: name })] }) };
  };
  const r = await updateProducts({ config, env: { RAKUTEN_APP_ID: 'APP', RAKUTEN_ACCESS_KEY: 'SECRETKEY' }, fetchImpl, wait: async () => {}, log: (m) => logs.push(m) });
  assert.equal(r.code, 0);
  assert.equal(r.ok, 3);
  assert.equal(r.failed, 1);
  assert.ok(!logs.join('\n').includes('SECRETKEY'));
  const saved = JSON.parse(await readFile(join(storeDir, 'products.json'), 'utf8'));
  assert.equal(saved.items['近藤健介 グッズ'].name, '近藤健介 フェイスタオル');
  // 取得から時間がたっていないものは取り直さない
  const again = await updateProducts({ config, env: { RAKUTEN_APP_ID: 'APP', RAKUTEN_ACCESS_KEY: 'K' }, fetchImpl, wait: async () => {}, log: () => {} });
  assert.equal(again.sent, 1);

  await runBuild({ config });
  const html = await readFile(join(config.outDir, 'columns', 'a.html'), 'utf8');
  assert.match(html, /近藤健介選手を応援するなら/);
  assert.match(html, /<ul class="aff-list has-cards">/);
  assert.match(html, /近藤健介 フェイスタオル/);
  assert.match(html, /1,210円/);
  assert.match(html, /_ex=300x300/);
  assert.match(html, /Amazonで探す/);
  assert.match(html, /Supported by Rakuten Developers/);
  assert.match(html, /<li class="aff-item"><span class="aff-kicker">野球のデータ分析の本/); // 取れなかったものは検索リンクのまま
});
