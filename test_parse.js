const fs = require('fs');
const Papa = require('./node_modules/papaparse');
const data = fs.readFileSync('public/data/data.csv', 'utf8');
const cleanCsv = data.substring(data.indexOf('Measure no.,Measure title'));
const results = Papa.parse(cleanCsv, {header: true});
console.log(Object.keys(results.data[0]).filter(k => k.includes('Traffic') || k.includes('status')));
