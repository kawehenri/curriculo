const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const MIME_BY_EXT = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

function mimeFor(filePath) {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function resolveBrowserExecutable() {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate));
}

async function inlineImages(page, htmlDir) {
  const srcList = await page.$$eval('img[src]', (imgs) =>
    imgs
      .map((img) => img.getAttribute('src'))
      .filter((src) => src && !src.startsWith('data:') && !/^https?:/i.test(src))
  );

  for (const src of [...new Set(srcList)]) {
    const imgPath = path.resolve(htmlDir, src);
    if (!fs.existsSync(imgPath)) {
      console.warn(`  Aviso: imagem não encontrada: ${imgPath}`);
      continue;
    }
    const buffer = fs.readFileSync(imgPath);
    const dataUri = `data:${mimeFor(imgPath)};base64,${buffer.toString('base64')}`;
    await page.evaluate(
      (oldSrc, newSrc) => {
        document.querySelectorAll(`img[src="${oldSrc}"]`).forEach((img) => {
          img.setAttribute('src', newSrc);
        });
      },
      src,
      dataUri
    );
  }
}

async function gerarPDF(page, htmlPath, pdfPath) {
  console.log(`Gerando PDF de: ${htmlPath}`);
  const htmlDir = path.dirname(htmlPath);

  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle0' });
  console.log('  Inlining imagens (base64)...');
  await inlineImages(page, htmlDir);
  await page.emulateMediaType('print');

  // HTML já define @page { size: A4; margin: 1.8cm 2cm; }
  await page.pdf({
    path: pdfPath,
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  });

  const stat = fs.statSync(pdfPath);
  console.log(`✓ PDF gerado: ${pdfPath} (${stat.size} bytes)\n`);
}

async function main() {
  const base = path.join(__dirname, 'MARY');
  const outputs = [
    {
      html: path.join(base, 'pt', 'index.html'),
      pdfs: [
        path.join(base, 'pt', 'curriculo_mary_pt.pdf'),
        path.join(base, 'Maryana_Cardoso_PT.pdf'),
      ],
    },
    {
      html: path.join(base, 'en', 'index.html'),
      pdfs: [
        path.join(base, 'en', 'curriculo_mary_en.pdf'),
        path.join(base, 'Maryana_Cardoso_EN.pdf'),
      ],
    },
  ];

  for (const { html } of outputs) {
    if (!fs.existsSync(html)) {
      console.error(`✗ Arquivo não encontrado: ${html}`);
      process.exit(1);
    }
  }

  console.log('='.repeat(50));
  console.log('Gerador de PDFs — Maryana Cardoso');
  console.log('='.repeat(50));
  console.log();

  const executablePath = resolveBrowserExecutable();
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  };
  if (executablePath) {
    launchOpts.executablePath = executablePath;
    console.log(`Browser: ${executablePath}\n`);
  }

  const browser = await puppeteer.launch(launchOpts);

  try {
    const page = await browser.newPage();
    for (const { html, pdfs } of outputs) {
      const primary = pdfs[0];
      await gerarPDF(page, html, primary);
      for (const extra of pdfs.slice(1)) {
        fs.copyFileSync(primary, extra);
        console.log(`✓ Cópia: ${extra}\n`);
      }
    }
  } finally {
    await browser.close();
  }

  console.log('='.repeat(50));
  console.log('Concluído.');
  console.log('='.repeat(50));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
