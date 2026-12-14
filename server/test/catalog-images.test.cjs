const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const catalog = JSON.parse(readFileSync(path.join(__dirname, '../data/catalog.json'), 'utf8'));
const imageRoot = path.join(__dirname, '../../public/catalog-images');

test('every catalog SKU points at a product image that ships with the frontend', () => {
  const missing = [];
  for (const item of catalog) {
    if (item.enabled === false) continue;
    assert.match(item.image ?? '', /^\/catalog-images\/[a-z0-9-]+\.jpg$/, `${item.id} image path`);
    assert.equal(item.image, `/catalog-images/${item.id}.jpg`, `${item.id} follows the importer naming rule`);
    if (!existsSync(path.join(imageRoot, path.basename(item.image)))) missing.push(item.id);
  }
  assert.deepEqual(missing, []);
});

test('product images are real JPEG files, not HTML fallbacks', () => {
  for (const name of readdirSync(imageRoot).filter((file) => file.endsWith('.jpg'))) {
    const head = readFileSync(path.join(imageRoot, name)).subarray(0, 3);
    assert.deepEqual([...head], [0xff, 0xd8, 0xff], `${name} is a JPEG`);
  }
});

test('frontend image keeps public/ so production nginx serves /catalog-images', () => {
  const dockerfile = readFileSync(path.join(__dirname, '../../Dockerfile'), 'utf8');
  assert.match(dockerfile, /COPY public \.\/public/);
  const nginx = readFileSync(path.join(__dirname, '../../deploy/nginx.conf'), 'utf8');
  assert.match(nginx, /location \^~ \/catalog-images\/ \{[^}]*try_files \$uri =404;/);
});
