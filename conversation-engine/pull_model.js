const http = require('http');

const data = JSON.stringify({
  name: 'all-minilm',
  stream: false
});

console.log('Starting pull of all-minilm...');
const req = http.request({
  hostname: 'localhost',
  port: 11434,
  path: '/api/pull',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  },
  timeout: 300000 // 5 minutes
}, (res) => {
  let b = '';
  res.on('data', c => b += c);
  res.on('end', () => {
    console.log('STATUS:', res.statusCode);
    console.log('RESPONSE:', b);
    process.exit(0);
  });
});

req.on('error', e => {
  console.error('ERROR:', e.message);
  process.exit(1);
});

req.on('timeout', () => {
  console.error('TIMEOUT');
  req.destroy();
  process.exit(1);
});

req.write(data);
req.end();
