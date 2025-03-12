const fs = require('fs');
const { exec } = require('child_process');
const path = require('path');
const os = require('os');

// Configuration
const programListPath = path.join(__dirname, 'magnet-cli/output/program_list.txt');
const outputDir = path.join(__dirname, 'idl_data');
const MAX_CONCURRENT = os.cpus().length; // Use number of CPU cores for parallelism
const BATCH_DELAY = 200; // ms between batches to avoid rate limiting

// Ensure output directory exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Process a single program ID
async function processProgramId(pubkey, index, total) {
  if (!pubkey.trim()) return;
  
  console.log(`[${index+1}/${total}] Processing: ${pubkey}`);
  
  // Check if output already exists to avoid duplicate work
  const outputPath = path.join(outputDir, `${pubkey}.json`);
  const accountOutputPath = path.join(outputDir, `${pubkey}_account.json`);
  
  if (fs.existsSync(accountOutputPath)) {
    console.log(`  Already fetched account data for ${pubkey}, skipping...`);
    return;
  }
  
  // Execute solana account command
  return new Promise((resolve) => {
    console.log(`  Fetching account data for ${pubkey}...`);
    exec(`solana account ${pubkey} --output json`, (error, stdout, stderr) => {
      if (error) {
        console.error(`  Error fetching account for ${pubkey}: ${error.message}`);
        resolve(); // Continue with next pubkey even if this one fails
        return;
      }
      
      if (stderr) {
        console.error(`  Warning: ${stderr}`);
      }
      
      try {
        // Write raw account data to file
        fs.writeFileSync(accountOutputPath, stdout);
        console.log(`  Saved account data to ${accountOutputPath}`);
        
        // Parse JSON to check if it has IDL data
        const accountData = JSON.parse(stdout);
        if (accountData && accountData.data && Array.isArray(accountData.data)) {
          // Try to parse IDL if it exists
          try {
            const binaryData = accountData.data[0];
            // If we found an IDL, save it separately
            if (binaryData.includes('{"version":"')) {
              // This might contain an IDL
              const startIndex = binaryData.indexOf('{"version":"');
              if (startIndex !== -1) {
                let jsonStr = binaryData.substring(startIndex);
                jsonStr = jsonStr.replace(/\\"/g, '"');
                // Clean up the string to make it valid JSON
                try {
                  const idlData = JSON.parse(jsonStr);
                  fs.writeFileSync(outputPath, JSON.stringify(idlData, null, 2));
                  console.log(`  Found and saved IDL to ${outputPath}`);
                } catch (e) {
                  console.log(`  Found potential IDL data but couldn't parse it: ${e.message}`);
                }
              }
            }
          } catch (parseErr) {
            console.log(`  No IDL data found or couldn't parse it: ${parseErr.message}`);
          }
        }
        
        resolve();
      } catch (writeErr) {
        console.error(`  Error saving data for ${pubkey}: ${writeErr.message}`);
        resolve(); // Continue with next pubkey
      }
    });
  });
}

// Process programs in parallel batches
async function processInBatches(pubkeys) {
  const total = pubkeys.length;
  console.log(`Processing ${total} pubkeys in parallel batches of ${MAX_CONCURRENT}`);
  
  for (let i = 0; i < pubkeys.length; i += MAX_CONCURRENT) {
    const batch = pubkeys.slice(i, i + MAX_CONCURRENT);
    console.log(`\nStarting batch ${Math.floor(i/MAX_CONCURRENT) + 1}/${Math.ceil(pubkeys.length/MAX_CONCURRENT)}`);
    
    // Process this batch in parallel
    await Promise.all(
      batch.map((pubkey, batchIndex) => processProgramId(pubkey, i + batchIndex, total))
    );
    
    // Add a delay between batches to avoid rate limiting
    if (i + MAX_CONCURRENT < pubkeys.length) {
      console.log(`Waiting ${BATCH_DELAY}ms before next batch...`);
      await new Promise(resolve => setTimeout(resolve, BATCH_DELAY));
    }
  }
}

// Main function to read program list and start processing
async function fetchIdls() {
  try {
    // Read file content line by line
    const fileContent = fs.readFileSync(programListPath, 'utf8');
    const pubkeys = fileContent.split('\n').filter(line => line.trim() !== '');
    
    console.log(`Found ${pubkeys.length} pubkeys in program_list.txt`);
    console.log(`Will process in parallel using ${MAX_CONCURRENT} concurrent operations`);

    // Process all pubkeys in parallel batches
    await processInBatches(pubkeys);
    
    console.log('\nDone fetching account data!');
    console.log('Now preparing data for training...');
    
    // Prepare data for training by collecting all IDLs
    prepareTrainingData();
    
  } catch (err) {
    console.error(`Error reading program list: ${err.message}`);
  }
}

function prepareTrainingData() {
  // Collect and prepare data for training
  const trainingData = [];
  
  // Read all files in the output directory
  const files = fs.readdirSync(outputDir);
  
  // Find IDL files (not the account data files)
  const idlFiles = files.filter(file => file.endsWith('.json') && !file.includes('_account'));
  
  console.log(`Found ${idlFiles.length} IDL files for training`);
  
  if (idlFiles.length === 0) {
    console.log('No IDL files found. Check if the programs in the list have IDLs available.');
    return;
  }
  
  // Process each IDL file
  for (const file of idlFiles) {
    try {
      const filePath = path.join(outputDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(content);
      
      // Create training example
      trainingData.push({
        program_id: file.replace('.json', ''),
        idl: data
      });
      
    } catch (err) {
      console.error(`Error processing IDL file ${file}: ${err.message}`);
    }
  }
  
  // Save training data
  const trainingDataPath = path.join(__dirname, 'idl_training_data.json');
  fs.writeFileSync(trainingDataPath, JSON.stringify(trainingData, null, 2));
  
  console.log(`Training data saved to ${trainingDataPath} with ${trainingData.length} examples`);
}

// Start the process
fetchIdls();
