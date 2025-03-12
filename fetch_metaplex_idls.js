const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

// Program IDs found in Metaplex Program Library
const PROGRAM_IDS = [
  'hausS13jsjafwWwGqZTUQRmWyvyxn9EQpqMwV1PBBmk', // Auction House
  'neer8g6yJq2mQM6KbnViEDAD4gr3gRZyMMf4F2p3MEh', // Auctioneer
  'qntmGodpGkrM42mN68VCZHXnKqDCT8rdY23wFcXCLPd', // Token Entangler
  'packFeFNZzMfD9aVWL7QbGz1WcU7R9zpf6pvNsw2BLu', // NFT Packs
  'gdrpGjVffourzkdDRrQmySw4aTHr8a3xmQzzxSwFD1a', // Gumdrop
  'cndy3Z4yapfJBmL3ShUp5exZKqR3z33thTzeNMm2gRZ', // Candy Machine
  'SaLeTjyUa5wXHnGuewUSyJ5JWZaHwz3TxqUntCE9czo', // Fixed Price Sale
  'hyDQ4Nz1eYyegS6JfenyKwKzYxRsCWCriYSAjtzP4Vg'  // Hydra
];

// Function to execute shell commands
function execPromise(command) {
  return new Promise((resolve, reject) => {
    console.log(`Running: ${command}`);
    exec(command, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error: ${error.message}`);
        reject(error);
        return;
      }
      if (stderr) {
        console.log(`stderr: ${stderr}`);
      }
      resolve(stdout);
    });
  });
}

// Create directories
const outputDir = path.join(__dirname, 'idl_data');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Fetch IDL using Anchor CLI
async function fetchIdl(programId) {
  try {
    console.log(`Fetching IDL for program: ${programId}`);
    
    // Try to fetch using anchor
    try {
      // Try with correct cluster parameter
      const idlData = await execPromise(`anchor idl fetch ${programId} --provider.cluster "https://api.mainnet-beta.solana.com"`);
      fs.writeFileSync(
        path.join(outputDir, `${programId}.json`), 
        idlData,
        'utf8'
      );
      console.log(`IDL for ${programId} saved successfully`);
      return true;
    } catch (anchorError) {
      console.log(`Anchor IDL fetch failed: ${anchorError.message}`);
      console.log('Trying alternative method...');
      
      // If Anchor fails, try to fetch using Solana CLI (if program is on-chain)
      const accountInfo = await execPromise(`solana account ${programId} --output json`);
      fs.writeFileSync(
        path.join(outputDir, `${programId}_account.json`),
        accountInfo,
        'utf8'
      );
      console.log(`Program account data for ${programId} saved`);
      return true;
    }
  } catch (error) {
    console.error(`Failed to fetch IDL for ${programId}: ${error.message}`);
    return false;
  }
}

// Check if IDL or account data exists for a program
function programDataExists(programId) {
  const idlPath = path.join(outputDir, `${programId}.json`);
  const accountPath = path.join(outputDir, `${programId}_account.json`);
  return fs.existsSync(idlPath) || fs.existsSync(accountPath);
}

// Process programs in parallel batches
async function processProgramsInBatches(programIds, batchSize = 2) {
  const totalPrograms = programIds.length;
  let processedCount = 0;
  let successCount = 0;
  
  // Filter out programs that already have data
  const programsToProcess = programIds.filter(id => !programDataExists(id));
  console.log(`${programIds.length - programsToProcess.length} programs already have data, skipping those`);
  
  for (let i = 0; i < programsToProcess.length; i += batchSize) {
    const batch = programsToProcess.slice(i, i + batchSize);
    console.log(`Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(programsToProcess.length/batchSize)} (${i+1}-${Math.min(i+batchSize, programsToProcess.length)} of ${programsToProcess.length})`);
    
    // Process each batch in parallel
    const results = await Promise.all(
      batch.map(async (programId) => {
        try {
          const success = await fetchIdl(programId);
          return { programId, success };
        } catch (error) {
          console.error(`Error processing ${programId}: ${error.message}`);
          return { programId, success: false };
        }
      })
    );
    
    // Count successes
    const batchSuccesses = results.filter(r => r.success).length;
    successCount += batchSuccesses;
    processedCount += batch.length;
    
    console.log(`Batch complete: ${batchSuccesses}/${batch.length} successful (Total: ${successCount}/${processedCount})`);
  }
  
  return { total: totalPrograms, processed: processedCount, success: successCount };
}

// Main execution
async function main() {
  try {
    // Fetch IDLs for all Metaplex programs
    console.log(`Starting to fetch IDLs for ${PROGRAM_IDS.length} Metaplex programs...`);
    
    const result = await processProgramsInBatches(PROGRAM_IDS);
    
    console.log(`Successfully fetched ${result.success}/${result.total} IDLs`);
    console.log('IDL fetching completed');
  } catch (error) {
    console.error(`Execution failed: ${error.message}`);
  }
}

main();
