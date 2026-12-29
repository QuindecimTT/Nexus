require('fs').writeFileSync(process.argv[2], process.argv.filter((_, i) => i !== 1 && i !== 2).join(' '));
