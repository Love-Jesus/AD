const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

async function minifyWidget() {
  const inputFile = path.join(__dirname, 'public', 'dist', 'widget.js');
  const outputFile = path.join(__dirname, 'public', 'dist', 'widget.min.js');

  try {
    // Check if input file exists
    if (!fs.existsSync(inputFile)) {
      console.error(`Input file not found: ${inputFile}`);
      process.exit(1);
    }

    // Read the input file
    const code = fs.readFileSync(inputFile, 'utf8');
    
    // Minify the code
    const result = await minify(code, {
      compress: {
        drop_console: false,
        drop_debugger: true
      },
      mangle: false,    // <==== disable variable renaming
      output: {
        comments: false
      }
    });

    if (result.error) {
      console.error('Minification error:', result.error);
      process.exit(1);
    }

    // Write the minified code to the output file
    fs.writeFileSync(outputFile, result.code);
    
    console.log(`Successfully minified ${inputFile} to ${outputFile}`);
    console.log(`Original size: ${(code.length / 1024).toFixed(2)} KB`);
    console.log(`Minified size: ${(result.code.length / 1024).toFixed(2)} KB`);
    console.log(`Reduction: ${(100 - (result.code.length / code.length) * 100).toFixed(2)}%`);
    
    return true;
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

minifyWidget();