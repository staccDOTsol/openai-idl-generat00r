const fs = require('fs');
const { exec } = require('child_process');
const path = require('path');

// Paths
const programListPath = path.join(__dirname, 'magnet-cli/output/program_list.txt');
const outputDir = path.join(__dirname, 'idl_data');

// Ensure output directory exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Read program list
async function fetchIdls() {
  try {
    // Read file content line by line
    const fileContent = fs.readFileSync(programListPath, 'utf8');
    const pubkeys = fileContent.split('\n').filter(line => line.trim() !== '');
    
    console.log(`Found ${pubkeys.length} pubkeys in program_list.txt`);
    
    // Process each pubkey
    for (let i = 0; i < pubkeys.length; i++) {
      const pubkey = pubkeys[i].trim();
      if (!pubkey) continue;
      
      console.log(`[${i+1}/${pubkeys.length}] Processing: ${pubkey}`);
      
      // Check if output already exists to avoid duplicate work
      const outputPath = path.join(outputDir, `${pubkey}.json`);
      const accountOutputPath = path.join(outputDir, `${pubkey}_account.json`);
      
      if (fs.existsSync(accountOutputPath)) {
        console.log(`  Already fetched account data for ${pubkey}, skipping...`);
        continue;
      }
      
      // Execute solana account command
      try {
        await new Promise((resolve, reject) => {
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
        
        // Add a small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
        
      } catch (execErr) {
        console.error(`  Error executing command for ${pubkey}: ${execErr.message}`);
      }
    }
    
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
