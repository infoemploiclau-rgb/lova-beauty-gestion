// Prépare les fichiers avant la compilation : logo dans la page, icônes de l'application
'use strict';
const fs = require('fs');
const path = require('path');
const Jimp = require('jimp');

(async () => {
  const logoB64 = fs.readFileSync(path.join(__dirname, 'assets', 'logo.jpg.b64'), 'utf8').trim();
  const srcDir = path.join(__dirname, 'app', 'src');
  const src = fs.readdirSync(srcDir).filter(n => /^part\d+\.html$/.test(n)).sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4))).map(n => fs.readFileSync(path.join(srcDir, n), 'utf8')).join('');
  fs.writeFileSync(path.join(__dirname, 'app', 'index.html'), src.replace('__LOGO__', 'data:image/jpeg;base64,' + logoB64));
  // Icône : la robe du logo, centrée sur fond sombre
  const logo = await Jimp.read(Buffer.from(logoB64, 'base64'));
  const k = logo.bitmap.width / 1054;
  const dress = logo.clone().crop(Math.round(70 * k), Math.round(170 * k), Math.round(610 * k), Math.round(770 * k));
  const side = Math.max(dress.bitmap.width, dress.bitmap.height) + Math.round(40 * k);
  const icon = new Jimp(side, side, 0x262a34ff);
  icon.composite(dress, Math.round((side - dress.bitmap.width) / 2), Math.round((side - dress.bitmap.height) / 2));
  fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
  await icon.clone().resize(512, 512).writeAsync(path.join(__dirname, 'build', 'icon.png'));
  await icon.clone().resize(256, 256).writeAsync(path.join(__dirname, 'app', 'icon.png'));
  console.log('Préparation terminée');
})().catch(e => { console.error(e); process.exit(1); });
