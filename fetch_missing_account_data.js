#!/usr/bin/env node
/**
 * Identify IDLs that don't have corresponding account data and fetch it.
 * This script looks for files that are either .json or -raw.txt without a matching _account.json
 * and fetches the account data for those program IDs.
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { Connection, PublicKey } = require('@solana/web3.js');

// Configuration
const RPC_URL = 'https://api.mainnet-beta.solana.com';
const idlDir = path.join(__dirname, 'idl_data');
const BATCH_SIZE = 5; // Process in small batches to avoid rate limiting

// Connect to Solana
const connection = new Connection(RPC_URL);

/**
 * Execute a shell command
 * @param {string} command Command to execute
 * @returns {Promise<string>} Command output
 */
function execCommand(command) {
  return new Promise((resolve, reject) => {
    exec(command, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error: ${error.message}`);
        reject(error);
        return;
      }
      if (stderr) {
        console.log(`Warning: ${stderr}`);
      }
      resolve(stdout);
    });
  });
}

/**
 * Fetch account data for a program ID
 * @param {string} programId The program ID to fetch
 * @returns {Promise<boolean>} Success indicator
 */
async function fetchAccountData(programId) {
  try {
    console.log(`Fetching account data for ${programId}...`);
    const outputPath = path.join(idlDir, `${programId}_account.json`);
    
    if (fs.existsSync(outputPath)) {
      console.log(`  Already have account data for ${programId}, skipping...`);
      return true;
    }

    // Use solana CLI to fetch account data
    const accountData = await execCommand(`solana account ${programId} --output json`);
    fs.writeFileSync(outputPath, accountData);
    console.log(`  Saved account data to ${outputPath}`);
    return true;
  } catch (error) {
    console.error(`  Failed to fetch account data for ${programId}: ${error.message}`);
    return false;
  }
}

/**
 * Find IDL files without corresponding account data
 */
function findIDLsWithoutAccountData() {
  const files = fs.readdirSync(idlDir);
  
  // Find IDL files (either .json without _account suffix or -raw.txt files)
  const idlFiles = files.filter(file => {
    // Match .json files that don't have _account suffix
    const isJsonIDL = file.endsWith('.json') && !file.includes('_account');
    // Match -raw.txt files
    const isRawIDL = file.endsWith('-raw.txt');
    return isJsonIDL || isRawIDL;
  });
  
  // For each IDL file, check if there's a corresponding _account.json
  const programIdsToFetch = [];
  
  idlFiles.forEach(file => {
    // Extract program ID from filename
    let programId;
    if (file.endsWith('-raw.txt')) {
      programId = file.replace('-raw.txt', '');
    } else if (file.endsWith('.json')) {
      programId = file.replace('.json', '');
    }
    
    // Check if account data exists
    const accountFile = path.join(idlDir, `${programId}_account.json`);
    if (!fs.existsSync(accountFile)) {
      programIdsToFetch.push(programId);
    }
  });
  
  return programIdsToFetch;
}

/**
 * Process program IDs in batches
 * @param {string[]} programIds Array of program IDs to fetch
 */
async function processInBatches(programIds) {
  console.log(`Found ${programIds.length} IDLs without account data`);
  
  // Process in batches
  for (let i = 0; i < programIds.length; i += BATCH_SIZE) {
    const batch = programIds.slice(i, Math.min(i + BATCH_SIZE, programIds.length));
    console.log(`\nProcessing batch ${Math.floor(i/BATCH_SIZE) + 1}/${Math.ceil(programIds.length/BATCH_SIZE)}`);
    
    // Process batch in parallel
    await Promise.all(batch.map(programId => fetchAccountData(programId)));
    
    // Add delay between batches
    if (i + BATCH_SIZE < programIds.length) {
      console.log(`Waiting 2 seconds before next batch...`);
      await new Promise(resolve => setTimeout(resolve, 2));
    }
  }
}

/**
 * Main function
 */
async function main() {
  try {
    const programIdsToFetch = findIDLsWithoutAccountData();
    if (programIdsToFetch.length === 0) {
      console.log('No missing account data found. All IDLs have corresponding account data.');
      return;
    }
    
    await processInBatches(programIdsToFetch);
    console.log('\nDone fetching missing account data!');
  } catch (error) {
    console.error(`Error: ${error.message}`);
  }
}

// Start the process
main();
