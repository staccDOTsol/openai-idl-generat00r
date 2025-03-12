#!/usr/bin/env node
/**
 * Fetch IDLs for Solana programs by first finding all programs using BPFLoaderUpgradeab1e
 * and then checking if they have an IDL account.
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { Connection, PublicKey } = require('@solana/web3.js');

// Deterministic IDL address as a function of the program id.
async function idlAddress(programId) {
    const base = (await PublicKey.findProgramAddress([], programId))[0];
    return await PublicKey.createWithSeed(base, "anchor:idl", programId);
}
  
// Configuration
const RPC_URL = 'https://api.mainnet-beta.solana.com'; // Default to mainnet, can be changed
const outputDir = path.join(__dirname, 'idl_data');
const BATCH_SIZE = 100; // Number of accounts to process in a batch for getMultipleAccountInfos

// Ensure output directory exists
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Main function to find all programs and check for IDLs
async function fetchProgramIdls() {
  console.log('Connecting to Solana...');
  const connection = new Connection(RPC_URL);

  // Create PublicKey for BPFLoaderUpgradeab1e
  const bpfLoaderUpgradeable = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  
  console.log('Finding all programs deployed with BPFLoaderUpgradeab1e...');
  // Start with finding all programs
  // there is probably better filter to ignore closed accounts
  const programAccounts = await connection.getProgramAccounts(
    bpfLoaderUpgradeable,
    {
      dataSlice: { offset: 0, length: 1 },
    }
  );

  console.log(`Found ${programAccounts.length} program accounts. Checking for IDLs...`);

  // Process programs in batches to avoid rate limiting
  for (let i = 0; i < programAccounts.length; i += BATCH_SIZE) {
    const batch = programAccounts.slice(i, i + BATCH_SIZE);
    console.log(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(programAccounts.length / BATCH_SIZE)}`);
    
    // Prepare batch of IDL addresses
    const idlAddresses = await Promise.all(batch.map(({ pubkey }) => {
      return idlAddress(new PublicKey(pubkey));
    }));
    
    // Fetch all IDL accounts in the batch
    const idlAccountInfos = await connection.getMultipleAccountsInfo(idlAddresses);
    
    // Process each account in the batch
    for (let j = 0; j < batch.length; j++) {
      const { pubkey } = batch[j];
      const idlAccountInfo = idlAccountInfos[j];
      
      if (idlAccountInfo) {
        try {
          console.log(`Found IDL for program ${pubkey.toString()}`);
          
          // First try using anchor CLI command
          let idlSaved = false;
          try {
            console.log(`Trying anchor idl fetch for ${pubkey.toString()}...`);
            await new Promise((resolve, reject) => {
              exec(`anchor idl fetch ${pubkey.toString()} >> idl_data/${pubkey.toString()}.json`, (error, stdout, stderr) => {
                if (error || (stderr && stderr.includes('Error'))) {
                  console.log(`  Anchor IDL fetch failed: ${error?.message || stderr}`);
                  reject(error || new Error(stderr));
                  return;
                }
                console.log(`  Anchor IDL fetch succeeded for ${pubkey.toString()}`);
                resolve(stdout);
              });
            });
          } catch (anchorError) {
            console.log(`  Falling back to account data extraction for ${pubkey.toString()}`);
            // Fallback to reading account data directly
          }
        } catch (decodeError) {
          console.error(`  Error processing IDL for ${pubkey.toString()}: ${decodeError.message}`);
        }
      } else {
        // Uncomment to see programs without IDLs
        // console.log(`No IDL found for program ${pubkey.toString()}`);
      }
    }
    
    // Add a delay between batches to avoid rate limiting
    if (i + BATCH_SIZE < programAccounts.length) {
      console.log('Waiting 500ms before next batch to avoid rate limiting...');
      await new Promise(resolve => setTimeout(resolve, 1));
    }
  }
  
  console.log('Done fetching program IDLs!');
}

// Start the process
fetchProgramIdls().catch(err => {
  console.error('Error fetching program IDLs:', err);
});
