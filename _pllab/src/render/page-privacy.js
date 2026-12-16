import { esc } from '../format.js';
import { page } from './layout.js';
import { LEAGUE } from '../league.js';
import { affiliateIds } from './affiliate.js';

export function renderPrivacy(ctx) {
  const root = './';
  ctx.root = root;
  const a = ctx.analytics || {};
  const enabled = (a.provider === 'ga4' && a.id) || (a.provider === 'umami' && a.id);
  const ga = a.provider === 'ga4';
  const body = `
<h1>プライバシーポリシー</h1>
<p class="muted small">対象: ${esc(ctx.site.name)}（${esc(ctx.basePath)} 以下のページ）</p>
<h2>アクセス解析</h2>
${
  enabled
    ? `<p>サイトの改善と、記事への導線の効果を確認するため、${ga ? 'Google LLC の「Google アナリティクス」' : '「Umami」'}を利用しています。ページを開いたときや note へのリンクをクリックしたときに、閲覧したページのURL、参照元、ブラウザ・端末の種類、おおまかな地域、クリックしたリンクの種類などが${ga ? 'Google' : 'Umami'}に送信されます。氏名やメールアドレスなど個人を直接特定する情報は送信しません。</p>
${ga ? '<p>Google アナリティクスは Cookie を使用します。データの取り扱いは <a href="https://policies.google.com/technologies/partner-sites?hl=ja" rel="noopener">Google のサービスを使用するサイトやアプリから収集した情報の Google による使用</a> をご覧ください。ブラウザの設定で Cookie を無効にするか、<a href="https://tools.google.com/dlpage/gaoptout?hl=ja" rel="noopener">Google アナリティクス オプトアウト アドオン</a>を使うと送信を止められます。</p>' : '<p>Umami は Cookie を使用しない方式で集計します。</p>'}`
    : '<p>現在、アクセス解析は使用していません。使用を開始する場合は、このページで送信先と内容をお知らせします。</p>'
}
<h2>外部サイトへのリンク</h2>
<p>note・Wikipedia・報道機関などの外部サイトへのリンクがあります。note へのリンクには、このサイトからの訪問であることが分かるパラメータ（utm_source=${esc(LEAGUE.utmSource)} など）を付けています。リンク先での情報の取り扱いは各サイトのポリシーに従います。</p>
<h2>広告</h2>
${
  ctx.siteUrl && /^ca-pub-\d{16}$/.test(ctx.adsense?.client || '')
    ? `<p>このサイトは、第三者配信の広告サービス「Google AdSense」を利用しています。Google などの第三者配信事業者は Cookie を使用して、利用者がこのサイトや他のサイトに過去にアクセスした際の情報に基づいて広告を配信します。</p>
<p>Google が広告 Cookie を使用することにより、Google やそのパートナーは、このサイトや他のサイトへのアクセス情報に基づいて適切な広告を表示できます。パーソナライズ広告は <a href="https://adssettings.google.com/" rel="noopener">広告設定</a> で無効にできます。詳しくは <a href="https://policies.google.com/technologies/ads?hl=ja" rel="noopener">Google の広告に関するポリシー</a> をご覧ください。</p>
<p>広告の表示により送信される主な情報: 閲覧したページのURL、ブラウザ・端末の種類、IPアドレス、Cookie の識別子。送信先: Google LLC。</p>`
    : '<p>現在、広告は掲載していません。掲載する場合は、配信事業者と送信される情報をこのページでお知らせします。</p>'
}
${affiliateSection(ctx)}
<h2>お問い合わせ</h2>
<p>このサイトは個人が運営する非公式のファンサイトです。${ctx.contact ? `お問い合わせは${esc(ctx.contact.label)}（<a href="${esc(ctx.contact.url)}" rel="noopener">${esc(ctx.contact.url)}</a>）からお願いします。` : `お問い合わせは<a href="https://github.com/${esc(ctx.repoSlug || '')}" rel="noopener">GitHub リポジトリ</a>からお願いします。`}</p>
`;
  return page({ title: 'プライバシーポリシー', root, current: '', body, ctx, realPage: true, pageMeta: { pageType: 'privacy' } });
}

function affiliateSection(ctx) {
  const { amazon, rakuten } = affiliateIds(ctx);
  if (!amazon && !rakuten) return '';
  const names = [amazon ? 'Amazonアソシエイト・プログラム（アマゾンジャパン合同会社）' : '', rakuten ? '楽天アフィリエイト（楽天グループ株式会社）' : ''].filter(Boolean);
  return `<h2>アフィリエイト</h2>
<p>このサイトは、${names.join('、')}に参加しています。コラムの「関連商品（PR）」のリンクは広告で、リンク先で商品が購入されると運営者に紹介料が支払われることがあります。</p>
${amazon ? '<p>Amazonのアソシエイトとして、当サイトは適格販売により収入を得ています。</p>' : ''}
${rakuten ? '<p>関連商品の写真は楽天のサーバーから読み込んで表示します。写真の表示の際に、閲覧したページのURL、ブラウザ・端末の種類、IPアドレスが楽天グループ株式会社に送信されます。</p>' : ''}
<p>リンクをクリックすると、各ストアが購入の成果を確認するために Cookie などを使用することがあります。このサイトからストアへ氏名やメールアドレスを送ることはありません。リンク先での情報の取り扱いは各ストアのプライバシー規約に従います。</p>`;
}
