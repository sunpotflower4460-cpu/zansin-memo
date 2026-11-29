import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [exportPath, outputPath] = process.argv.slice(2);
if (!exportPath || !outputPath) throw new Error('Usage: node scripts/package-plus-review.mjs <web export> <empty output directory>');

const source = resolve(exportPath);
const output = resolve(outputPath);
const landing = fileURLToPath(new URL('../review/plus/', import.meta.url));
const require = createRequire(import.meta.url);
const iconFont = require.resolve('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf');
const [html, font] = await Promise.all([readFile(join(source, 'index.html'), 'utf8'), readFile(iconFont)]);
if (!html.includes('</head>') || html.includes('id="expo-generated-fonts"')) throw new Error('Unexpected Expo HTML shell');

// Expo can paint icon glyphs before the font request completes on iOS browsers.
// Register the bundled typeface in Expo's stylesheet before the app mounts.
const fontStyle = `<style id="expo-generated-fonts">@font-face{font-family:ionicons;src:url(data:font/ttf;base64,${font.toString('base64')}) format("truetype");font-display:block}</style>`;
await mkdir(output, { recursive: true });
if ((await readdir(output)).length) throw new Error('The Plus review output directory must be empty');
await cp(source, output, { recursive: true });
await mkdir(join(output, 'try'));
await writeFile(join(output, 'try', 'index.html'), html.replace('</head>', `${fontStyle}\n</head>`));
await cp(landing, output, { recursive: true });
