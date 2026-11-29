#!/usr/bin/env node
/* Tests for meta-adlib-verify.js pure parts: advertiser matching and the active-ad count parse.
 * Cases are the real typeahead options captured in the 2026-11-29 probe. The live browser path is
 * covered by the probe in the run transcript, not here (no network in tests). */
const { scoreMatch, pickBest, parseActive, norm } = require('../scripts/meta-adlib-verify.js');
let fails = 0;
const check = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };

// the quoted first option is the keyword search, never a page
const wsh = ['"West Shore Home"', 'West Shore Home', 'West Shore Home Partner', 'West Shore Home Flooring Partner'];
const b1 = pickBest('West Shore Home', wsh);
check('skips quoted keyword option, picks exact page', b1.text === 'West Shore Home' && b1.score === 1);

const b2 = pickBest('Kitchen Concepts & Design Center', ['"Kitchen Concepts & Design Center"', 'Kitchen Concepts & Design Center, LLC']);
check('& and LLC normalised away', b2.text === 'Kitchen Concepts & Design Center, LLC' && b2.score === 1);

// advertiser that appends the city still matches when the lead city is known
check('city suffix on page name accepted with city', scoreMatch('Mr Bathroom Remodeling', 'Mr Bathroom Remodeling Houston', 'Houston, TX') === 1);
// a franchise page for a different city must not score as a match
check('other-city franchise page rejected', pickBest('Re-Bath of Phoenix', ['Re-Bath of Tampa Bay', 'Re-Bath'], 'Phoenix, AZ').text !== 'Re-Bath of Tampa Bay');
// a generic short page name must not swallow a specific lead
check('generic page "Bath Remodeling" does not match a named lead',
  pickBest('Ortega Bath Remodeling', ['Bath Remodeling'], 'Atlanta, GA').index === null);
check('only quoted option -> no match', pickBest('Crescent Remodeling', ['"Crescent Remodeling"']).index === null);

check('parse ~28 results', parseActive('Cookies / ~28 results / Filters') === 28);
check('parse 1 result', parseActive('1 result') === 1);
check('parse ~1,200 results', parseActive('~1,200 results') === 1200);
check('No ads match -> 0', parseActive('No ads match your search criteria') === 0);
check('not rendered -> null', parseActive('Ad Library Report') === null);
check('norm drops stopwords + punctuation', norm("The Bath Co., LLC").join(' ') === 'bath');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
