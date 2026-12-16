import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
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
  assert.deepEqual(columnProducts({ ...c, products: ['双眼鏡', '応援バット'] }, { teams: TEAMS }), [
    { label: '双眼鏡', keyword: '双眼鏡' }, { label: '応援バット', keyword: '応援バット' },
  ]);
});

test('ビルド: IDを入れたときだけ、コラムに関連商品・フッターとプライバシーポリシーに表記', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'pllab-aff-'));
  const base = loadConfig();
  const config = { ...base, outDir: join(tmp, 'on'), siteUrl: 'https://example.com', affiliate: { amazonTag: 'labo-22', rakutenId: RID } };
  await runBuild({ config });
  const f = (await readdir(join(config.outDir, 'columns'))).find((x) => x !== 'index.html');
  const col = await readFile(join(config.outDir, 'columns', f), 'utf8');
  assert.match(col, /関連商品 <span class="aff-pr">PR<\/span>/);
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
