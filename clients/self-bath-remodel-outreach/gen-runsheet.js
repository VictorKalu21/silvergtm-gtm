#!/usr/bin/env node
/* gen-runsheet.js :: US bathroom remodelers, starting set (5 metros). One row per QUERY x ANCHOR at zoom 13;
 * scrape.js paginates each viewport and splits once where it saturates. WESTERN LONGITUDES ARE NEGATIVE.
 * Usage: node gen-runsheet.js  -> self-bath-remodel-runsheet.csv */
const fs = require('fs'), path = require('path');
const QUERIES = [
  { q: 'Bathroom remodeler', icp: 'bath', pri: 'P1' },
  { q: 'Kitchen remodeler', icp: 'bath', pri: 'P2' },
  { q: 'Remodeler', icp: 'bath', pri: 'P2' },
  { q: 'bathroom remodeling company', icp: 'kw:bath', pri: 'P3' },
  { q: 'walk-in shower installation', icp: 'kw:bath', pri: 'P3' },
  { q: 'tub to shower conversion', icp: 'kw:bath', pri: 'P3' },
];
const ANCHORS = [ // [state, metro, slug, lat, lng]
  ['TX','houston','houston',29.7604,-95.3698], ['TX','houston','katy',29.7858,-95.8245], ['TX','houston','the-woodlands',30.1658,-95.4613],
  ['TX','houston','sugar-land',29.6197,-95.6349], ['TX','houston','pearland',29.5636,-95.2860],
  ['FL','tampa','tampa',27.9506,-82.4572], ['FL','tampa','st-petersburg',27.7676,-82.6403], ['FL','tampa','clearwater',27.9659,-82.8001],
  ['FL','tampa','brandon',27.9378,-82.2859], ['FL','tampa','wesley-chapel',28.2397,-82.3279],
  ['AZ','phoenix','phoenix',33.4484,-112.0740], ['AZ','phoenix','scottsdale',33.4942,-111.9261], ['AZ','phoenix','mesa',33.4152,-111.8315],
  ['AZ','phoenix','chandler',33.3062,-111.8413], ['AZ','phoenix','glendale',33.5387,-112.1860], ['AZ','phoenix','peoria',33.6292,-112.3679],
  ['GA','atlanta','atlanta',33.7490,-84.3880], ['GA','atlanta','marietta',33.9526,-84.5499], ['GA','atlanta','alpharetta',34.0754,-84.2941],
  ['GA','atlanta','lawrenceville',33.9562,-83.9880], ['GA','atlanta','peachtree-city',33.3968,-84.5958],
  ['NC','charlotte','charlotte',35.2271,-80.8431], ['NC','charlotte','huntersville',35.4107,-80.8429], ['NC','charlotte','matthews',35.1168,-80.7237],
  ['NC','charlotte','gastonia',35.2621,-81.1873], ['NC','charlotte','concord',35.4088,-80.5795],
];
const rows = ['cell_id,icp_type,query,lat,lng,zoom,priority'];
for (const [st, metro, slug, lat, lng] of ANCHORS) for (const q of QUERIES)
  rows.push([`${st}-${slug}-${q.q.toLowerCase().replace(/[^a-z]+/g, '-')}`, q.icp, q.q, lat, lng, 13, q.pri].join(','));
fs.writeFileSync(path.join(__dirname, 'self-bath-remodel-runsheet.csv'), rows.join('\n') + '\n');
console.log(`anchors ${ANCHORS.length} x queries ${QUERIES.length} = ${rows.length - 1} rows`);
