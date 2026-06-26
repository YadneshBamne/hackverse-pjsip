const http = require('http');

http.get('http://localhost:11434/api/tags', (res) => {
  let b = '';
  res.on('data', c => b += c);
  res.on('end', () => {
    try {
      const data = JSON.parse(b);
      console.log('Installed models:');
      data.models.forEach(m => console.log(`- ${m.name}`));
    } catch(e) {
      console.log('Failed to parse:', b);
    }
    process.exit(0);
  });
}).on('error', e => {
  console.error(e);
  process.exit(1);
});
