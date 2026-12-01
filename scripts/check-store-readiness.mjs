// App Store 提出前の機械的な確認。`npm run check:store` で実行する。
// `--online` を付けると、公開URLがログインなしで開けることも確認する。
// アカウント作業・署名・実機確認はここでは判定しない（docs/app-store-readiness.md を参照）。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const read = (relative) => readFileSync(path(relative), 'utf8');

const results = [];
const check = (ok, label, detail = '') => results.push({ ok: Boolean(ok), label, detail });

const submission = read('docs/app-store-submission.md');
const app = JSON.parse(read('app.json')).expo;

const row = (name) => submission.match(new RegExp(`^\\| ${name} \\| (.+?) \\|$`, 'm'))?.[1].trim() ?? '';
const block = (heading) =>
  submission.match(new RegExp(`^### ${heading}\\n\\n\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``, 'm'))?.[1] ?? '';

function limit(label, value, max, size = [...value].length, unit = '文字') {
  check(value && size <= max, label, value ? `${size}/${max}${unit}` : '提出パッケージに見つからない');
}

limit('アプリ名', row('アプリ名'), 30);
limit('サブタイトル', row('サブタイトル'), 30);
limit('プロモーションテキスト', block('プロモーションテキスト'), 170);
limit('説明文', block('説明文'), 4000);
const keywords = block('キーワード');
limit('キーワード', keywords, 100, Buffer.byteLength(keywords), 'バイト');

check(/^\d{4} \S/.test(row('著作権')), '著作権表記（年と権利者名）', row('著作権'));
check(row('Bundle ID') === `\`${app.ios.bundleIdentifier}\``, 'Bundle ID が app.json と一致', app.ios.bundleIdentifier);
check(row('バージョン').startsWith(app.version), 'バージョンが app.json と一致', app.version);
check(app.ios.config?.usesNonExemptEncryption === false, '暗号化申告');
check(app.ios.privacyManifests?.NSPrivacyTracking === false, 'プライバシーマニフェスト（トラッキングなし）');

const appInfo = read('src/config/appInfo.ts');
const urls = [
  ['PRIVACY_POLICY_URL', 'プライバシーポリシーURL'],
  ['SUPPORT_URL', 'サポートURL'],
].map(([constant, label]) => {
  const url = appInfo.match(new RegExp(`${constant} = '([^']+)'`))?.[1] ?? '';
  check(url && row(label) === url, `${label}がアプリと提出パッケージで一致`, url);
  return [label, url];
});

// 連絡先は、公開ページの目印の間にメールアドレスか電話番号があることを確認する。
const contact = read('docs/support.md').match(/<!-- contact:start -->([\s\S]*?)<!-- contact:end -->/)?.[1] ?? '';
check(
  !contact.includes('未記入') && /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}|\+?\d[\d -]{8,}\d/i.test(contact),
  'サポートページの連絡先',
  'docs/support.md にメールアドレスまたは電話番号を記載する',
);

function png(relative) {
  const data = readFileSync(path(relative));
  let alpha = data[25] === 4 || data[25] === 6;
  for (let offset = 8; offset + 8 <= data.length; offset += data.readUInt32BE(offset) + 12) {
    if (data.toString('latin1', offset + 4, offset + 8) === 'tRNS') alpha = true;
  }
  return { size: `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, alpha };
}

const icon = png(app.icon);
check(icon.size === '1024x1024' && !icon.alpha, 'アイコン（1024×1024・透過なし）', icon.size);

// https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
for (const [label, folder, sizes] of [
  ['画像 iPhone with Dynamic Island（medium）', 'docs/store-screenshots', ['1179x2556', '1206x2622']],
  ['画像 iPhone with Dynamic Island（large）', 'docs/store-screenshots/large', ['1260x2736', '1290x2796', '1320x2868']],
]) {
  const files = existsSync(path(folder)) ? readdirSync(path(folder)).filter((name) => name.endsWith('.png')) : [];
  const wrong = files.filter((name) => {
    const image = png(`${folder}/${name}`);
    return image.alpha || !sizes.includes(image.size);
  });
  check(files.length >= 1 && files.length <= 10 && wrong.length === 0, label,
    wrong.length ? `寸法か透過が不適合: ${wrong.join(', ')}` : `${files.length}枚`);
}

if (process.argv.includes('--online')) {
  for (const [label, url] of urls) {
    const status = await fetch(url, { signal: AbortSignal.timeout(20000) })
      .then((response) => response.status)
      .catch((error) => error.name);
    check(status === 200, `${label}が開ける`, String(status));
  }
}

for (const { ok, label, detail } of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
const failed = results.filter((result) => !result.ok).length;
console.log(failed ? `\n未達 ${failed} 件` : '\nすべて合格');
process.exitCode = failed ? 1 : 0;
