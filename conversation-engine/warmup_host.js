const http = require('http');

const data = JSON.stringify({
  model: 'qwen2.5:3b',
  prompt: 'warmup'
});

const req = http.request({
  hostname: 'localhost',
  port: 11434,
  path: '/api/embeddings',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  },
  timeout: 120000
}, (res) => {
  let b = '';
  res.on('data', c => b += c);
  res.on('end', () => {
    console.log('STATUS:', res.statusCode);
    console.log('OUTPUT:', b.substring(0, 100));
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
console.log('Sent warmup request to localhost:11434...');
