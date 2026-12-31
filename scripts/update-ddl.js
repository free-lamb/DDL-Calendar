'use strict';
// Regenerates assets/ddl-snapshot.json (the deadline data bundled with the app).
// Usage: npm run ddl            → downloads from ccfddl
//        node scripts/update-ddl.js path/to/allconf.yml   → uses a local copy
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { YEAR, normalize } = require('../ddl');

const SOURCE = 'https://ccfddl.com/conference/allconf.yml';

(async () => {
  const local = process.argv[2];
  const text = local ? fs.readFileSync(local, 'utf8') : await (await fetch(SOURCE)).text();
  const items = normalize(yaml.load(text));
  const out = path.join(__dirname, '..', 'assets', 'ddl-snapshot.json');
  fs.writeFileSync(out, JSON.stringify({ year: YEAR, items, fetchedAt: Date.now(), source: SOURCE }, null, 1));
  const upcoming = items.filter((c) => c.deadlines.some((d) => d.at > Date.now())).length;
  console.log(`${items.length} conferences (${upcoming} with upcoming ${YEAR} deadlines) → ${out}`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
