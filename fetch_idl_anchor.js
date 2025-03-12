#!/usr/bin/env node
/**
 * Fetch IDLs for Solana programs using both Anchor IDL fetch and account data extraction.
 * This script tries to fetch IDLs using anchor first, then falls back to account data extraction.
 */

const fs = require('fs');
const { exec } = require('child_process');
const path = require('path');
const os = require('os');

// Configuration
const programListPath = path.join(__dirname, 'magnet-cli/output/program_list.txt');
const outputDir = path.join(__dirname, 'idl_data');
const MAX_CONCURRENT = 5000; // Increased batch size to 500
const BATCH_DELAY = 2; // ms between batches to avoid rate limiting

// Ensure output directory exists

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Process a single program ID using Anchor and fallback methods
async function processProgramId(pubkey, index, total) {
  if (!pubkey.trim()) return;
  
  console.log(`[${index+1}/${total}] Processing: ${pubkey}`);
  
  // Check if output already exists to avoid duplicate work
  const outputPath = path.join(outputDir, `${pubkey}.json`);
  
  if (fs.existsSync(outputPath)) {
    console.log(`  Already fetched IDL for ${pubkey}, skipping...`);
    return;
  }
  
  // First try Anchor IDL fetch
  try {
    console.log(`  Trying anchor idl fetch for ${pubkey}...`);
    await new Promise((resolve, reject) => {
      exec(`anchor idl fetch ${pubkey}`, (error, stdout, stderr) => {
        if (error) {
          console.log(`  Anchor IDL fetch failed: ${error.message}`);
          resolve(false); // Continue to fallback method
          return;
        }
        
        if (stderr && stderr.includes('Error')) {
          console.log(`  Anchor IDL fetch failed: ${stderr}`);
          resolve(false); // Continue to fallback method
          return;
        }
        
        try {
          // Anchor saves the IDL to a file with the program ID as the name
          // We need to check if the file exists and then move it to our output directory
          const anchorIdlPath = path.join(process.cwd(), `${pubkey}.json`);
          if (fs.existsSync(anchorIdlPath)) {
            const idlContent = fs.readFileSync(anchorIdlPath, 'utf8');
            try {
              // Validate that it's a proper IDL
              const idlData = JSON.parse(idlContent);
              if (idlData && idlData.version) {
                fs.writeFileSync(outputPath, JSON.stringify(idlData, null, 2));
                fs.unlinkSync(anchorIdlPath); // Remove the file created by anchor
                console.log(`  Successfully fetched and saved Anchor IDL to ${outputPath}`);
                resolve(true); // Successfully fetched using Anchor
                return;
              }
            } catch (e) {
              console.log(`  Found Anchor output but it doesn't look like a valid IDL: ${e.message}`);
              // Try to clean up the file even if it's not valid
              try { fs.unlinkSync(anchorIdlPath); } catch (unlinkErr) {}
            }
          }
          
          console.log(`  Anchor IDL fetch didn't produce valid output`);
          resolve(false); // Continue to fallback method
        } catch (readErr) {
          console.error(`  Error processing Anchor output for ${pubkey}: ${readErr.message}`);
          resolve(false); // Continue to fallback method
        }
      });
    });
    
    // If we're here and the file exists, we've successfully fetched using Anchor
    if (fs.existsSync(outputPath)) {
      return;
    }
  } catch (anchorErr) {
    console.error(`  Error executing anchor command for ${pubkey}: ${anchorErr.message}`);
  }
  
  // Fallback to account data extraction
  console.log(`  Falling back to account data extraction for ${pubkey}...`);
  const accountOutputPath = path.join(outputDir, `${pubkey}_account.json`);
  
  // Check if we already have account data
  let needToFetchAccount = false;
  if (fs.existsSync(accountOutputPath)) {
    console.log(`  Found existing account data at ${accountOutputPath}`);
    needToFetchAccount = false;
  }
  
  // Only fetch account data if we don't have it already
  if (needToFetchAccount) {
    try {
      await new Promise((resolve) => {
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
            resolve();
          } catch (writeErr) {
            console.error(`  Error saving account data for ${pubkey}: ${writeErr.message}`);
            resolve(); // Continue with next pubkey
          }
        });
      });
    } catch (execErr) {
      console.error(`  Error executing solana account command for ${pubkey}: ${execErr.message}`);
    }
  }
  
  // Attempt to extract IDL from account data if it exists
  if (fs.existsSync(accountOutputPath)) {
    try {
      const accountDataStr = fs.readFileSync(accountOutputPath, 'utf8');
      const accountData = JSON.parse(accountDataStr);
      if (accountData && accountData.data && Array.isArray(accountData.data)) {
        try {
          const binaryData = accountData.data[0];
          if (binaryData.includes('{"version":"')) {
            const startIndex = binaryData.indexOf('{"version":"');
            if (startIndex !== -1) {
              let jsonStr = binaryData.substring(startIndex);
              jsonStr = jsonStr.replace(/\\"/g, '"');
              try {
                const idlData = JSON.parse(jsonStr);
                fs.writeFileSync(outputPath, JSON.stringify(idlData, null, 2));
                console.log(`  Extracted and saved IDL to ${outputPath}`);
              } catch (e) {
                console.log(`  Found potential IDL data but couldn't parse it: ${e.message}`);
              }
            }
          } else {
            console.log(`  No IDL data found in account data`);
          }
        } catch (parseErr) {
          console.log(`  No IDL data found or couldn't parse it: ${parseErr.message}`);
        }
      }
    } catch (readErr) {
      console.error(`  Error processing account data for ${pubkey}: ${readErr.message}`);
    }
  }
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
    console.log(`Will try using 'anchor idl fetch' first, then fall back to account data extraction`);

    // Process all pubkeys in parallel batches
    await processInBatches(pubkeys);
    
    console.log('\nDone fetching IDLs!');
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
