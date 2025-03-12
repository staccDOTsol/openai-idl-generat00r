const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

// This script fetches IDLs from Solana programs using Anchor CLI
// It also downloads binaries for comparison

// List of Candy Machine program IDs to analyze
const PROGRAM_IDS = [
  'cndyAnrLdpjq1Ssp1z8xxDsB8dxe7u4HL5Nxi2K5WXZ', // Original Candy Machine
  'cndy3Z4yapfJBmL3ShUp5exZKqR3z33thTzeNMm2gRZ', // Additional Candy Machine
  'CMZYPASGWeTz7RNGHaRJfCq2XQ5pYK6nDvVQxzkH51zb', // Additional Candy Machine
  'CndyV3LdqHUfDLmE5naZjVN8rBZz4tqhdefbAnjHG3JR'  // Additional Candy Machine
];

// Main reference program ID (will be used as the referent for magnet-cli)
const REFERENCE_PROGRAM_ID = 'cndyAnrLdpjq1Ssp1z8xxDsB8dxe7u4HL5Nxi2K5WXZ';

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

// Use magnet-cli to find similar programs
async function findSimilarPrograms(programId) {
  try {
    // First list programs (limited to 100 for testing)
    await execPromise(`cd magnet-cli && ./target/release/magnet-cli list-programs --output output/program_list.txt`);
    console.log('Program list created');
    
    // Take a subset for analysis (for testing purposes)
    await execPromise(`head -n 100 magnet-cli/output/program_list.txt > magnet-cli/output/program_list_subset.txt`);
    
    // Add our target program if not already in the list
    await execPromise(`echo "${programId}" >> magnet-cli/output/program_list_subset.txt`);
    
    // Run analysis
    await execPromise(`cd magnet-cli && ./target/release/magnet-cli analyze --input output/program_list_subset.txt --output output/analysis.json --referent-addr ${programId} --tx-cnt 50`);
    console.log('Analysis completed');
    
    // Generate report
    await execPromise(`cd magnet-cli && ./target/release/magnet-cli pick-top --input output/analysis.json --n 10`);
    
    console.log('Similar programs report generated');
  } catch (error) {
    console.error(`Failed to analyze programs: ${error.message}`);
  }
}

// Check if IDL or account data exists for a program
function programDataExists(programId) {
  const idlPath = path.join(outputDir, `${programId}.json`);
  const accountPath = path.join(outputDir, `${programId}_account.json`);
  return fs.existsSync(idlPath) || fs.existsSync(accountPath);
}

// Process programs in parallel batches
async function processProgramsInBatches(programIds, batchSize = 5) {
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

// Fetch IDLs for all programs in the subset list
async function fetchAllSubsetIdls() {
  try {
    // Check if the subset file exists
    if (!fs.existsSync('magnet-cli/output/program_list_subset.txt')) {
      console.log('Program list subset file not found');
      return;
    }

    // Read the program IDs from the subset file
    const data = fs.readFileSync('magnet-cli/output/program_list_subset.txt', 'utf8');
    const programIds = data.split('\n').filter(id => id.trim() !== '');

    console.log(`Fetching IDLs for ${programIds.length} programs from subset...`);
    
    // Process in parallel batches
    const result = await processProgramsInBatches(programIds);
    
    console.log(`Successfully fetched ${result.success}/${result.total} IDLs from subset`);
  } catch (error) {
    console.error(`Failed to fetch subset IDLs: ${error.message}`);
  }
}

// Main execution
async function main() {
  try {
    let successCount = 0;
    
    // Fetch IDLs for all specified Candy Machine programs
    console.log(`Starting to fetch IDLs for ${PROGRAM_IDS.length} Candy Machine programs...`);
    
    for (const programId of PROGRAM_IDS) {
      const success = await fetchIdl(programId);
      if (success) {
        successCount++;
      }
    }
    
    console.log(`Successfully fetched ${successCount}/${PROGRAM_IDS.length} IDLs`);
    
    // Use the reference program to find similar programs
    console.log(`Using ${REFERENCE_PROGRAM_ID} as reference for similarity analysis`);
    await findSimilarPrograms(REFERENCE_PROGRAM_ID);
    
    // Also add the other program IDs to the analysis
    console.log('Adding other Candy Machine programs to the analysis');
    for (const programId of PROGRAM_IDS) {
      if (programId !== REFERENCE_PROGRAM_ID) {
        await execPromise(`echo "${programId}" >> magnet-cli/output/program_list_subset.txt`);
      }
    }
    
    // Fetch IDLs for all programs in the subset list
    await fetchAllSubsetIdls();
    
    console.log('IDL fetching and program analysis completed');
  } catch (error) {
    console.error(`Execution failed: ${error.message}`);
  }
}

main();
