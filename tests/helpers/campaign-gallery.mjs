import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const titles = [
  'Campaign flight', 'Steering without aim assist', 'Perfect alignment', 'Moving target prediction',
  'Aim assist engaged', 'Enemy wave', 'Rift Admiral · Tendril Controls', 'Exposed Nexus Core',
  'Hull occlusion', 'Stacked arsenal', 'Live targeting controls', 'Predator’s Gaze · acquisition',
  'Black Armor · barrel roll', 'Ultra Ultimate · teleport', 'Final escape',
];

// Arrange the original frames with CSS. Both details use the same scale
// and center the primary on the same pixel. Leave the raw captures intact.
export async function campaignGallery(browser, dir, frames, arenaCenter) {
  const moving = frames[3];
  const detail = (title, note, name, [x, y]) => `
    <article>
      <h2>${title}</h2><p>${note}</p>
      <a href="${name}.png" class="crop"><img src="${name}.png" alt="${title} close-up"
        style="left:${(264 - Math.round(x)) / 8}%;top:${(204 - Math.round(y)) / 3.28}%"></a>
      <a href="${name}.png"><img src="${name}.png" alt="${title} full frame"></a>
    </article>`;
  const shots = frames.map(({ name }, i) => [name, titles[i]]);
  shots.splice(9, 0, ['09b-occlusion-disabled', 'Same frame · occlusion disabled']);
  shots.push(['16-crucible-reference', 'Crucible reference']);
  const index = dir + 'index.html';
  writeFileSync(index, `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Rift Pirates · Dual targeting</title>
    <style>
      *{box-sizing:border-box}body{margin:auto;background:#080d19;color:#f5f8ff;font:16px system-ui;max-width:1688px}
      section,main{padding:32px;background:#080d19}.pair,main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
      header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334156;padding-bottom:20px}
      b,small{font:700 15px ui-monospace,monospace;text-transform:uppercase;letter-spacing:2px;color:#abff32}
      small{color:#afc4da;font-size:13px}h2{font-size:29px;letter-spacing:-.6px;margin:20px 0 5px}
      p{margin:0 0 20px;color:#afc4da;line-height:1.55}a{display:block;color:inherit;text-decoration:none}
      a:hover{color:#abff32}img{display:block;width:100%}.crop{position:relative;overflow:hidden;aspect-ratio:800/328;margin-bottom:12px}
      .crop img{position:absolute;width:209%}main{background:#0f1726}main header{grid-column:1/-1}
      main a{font-size:19px;font-weight:600;padding-bottom:16px}main img{margin-bottom:12px}
      @media(max-width:850px){.pair,main{grid-template-columns:100%}header{align-items:start;flex-direction:column;gap:12px}section,main{padding:16px}}
    </style>
    <section><header><b>Rift Pirates &nbsp; / &nbsp; Dual targeting</b><small>Same scale &nbsp; · &nbsp; 1672 × 940 captures</small></header>
    <div class="pair">
    ${detail('Campaign', 'A strafing Red Corsair with aim assist released. The amber ring marks the intercept. Both sights stay on the gun axis.', moving.name, moving.near)}
    ${detail('The Crucible', 'The Kestrel reference run. The amber arc shows the arena’s timed missile lock.', '16-crucible-reference', arenaCenter)}
    </div></section>
    <main><header><b>Flight captures</b><small>Open a frame for its full-resolution PNG</small></header>
    ${shots.map(([name, title]) => `<a href="${name}.png"><img src="${name}.png" alt="${title}" loading="lazy"><b>${name.split('-')[0]}</b> &nbsp; ${title}</a>`).join('')}
    </main></html>`);
  const page = await browser.newPage();
  await page.setViewport({ width: 1688, height: 1100 });
  await page.goto(pathToFileURL(index).href);
  await page.evaluate(() => Promise.all([...document.querySelectorAll('section img')].map(img => img.decode())));
  await (await page.$('section')).screenshot({ path: dir + 'comparison.png' });
  await page.close();
}
