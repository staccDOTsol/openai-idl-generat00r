import os
import json
import glob
import argparse
import subprocess
import pandas as pd
from tqdm import tqdm
from datetime import datetime
from openai import OpenAI

# This script prepares IDL data and fine-tunes an OpenAI model to generate
# IDLs from compiled Solana program binaries

# Set up OpenAI client with API key
openai_api_key = os.getenv("OPENAI_API_KEY")
if not openai_api_key:
    raise ValueError("OPENAI_API_KEY environment variable not set")

client = OpenAI(api_key=openai_api_key)

def collect_idls_and_accounts(idl_dir="idl_data"):
    """Collect all IDLs and account data from the specified directory"""
    print(f"Collecting IDLs and account data from {idl_dir}")
    all_files = glob.glob(f"{idl_dir}/*.json")
    
    idls = []
    account_data = []
    
    for file_path in all_files:
        try:
            with open(file_path, 'r') as f:
                data = json.load(f)
                program_id = os.path.splitext(os.path.basename(file_path))[0]
                
                # Check if this is account data (with _account suffix)
                if "_account" in program_id:
                    # Extract actual program ID by removing _account suffix
                    clean_program_id = program_id.replace("_account", "")
                    account_data.append({
                        "program_id": clean_program_id,
                        "account_data": data
                    })
                    print(f"Loaded account data for program {clean_program_id}")
                else:
                    # This is a regular IDL
                    idls.append({
                        "program_id": program_id,
                        "idl": data
                    })
                    print(f"Loaded IDL for program {program_id}")
        except json.JSONDecodeError:
            print(f"Error parsing JSON from {file_path}")
        except Exception as e:
            print(f"Error processing {file_path}: {str(e)}")
    
    print(f"Collected {len(idls)} IDLs and {len(account_data)} account data files")
    return idls, account_data

def synthesize_idl_from_account(account_info):
    """Create a synthetic IDL from account data for training purposes"""
    try:
        program_id = account_info["program_id"]
        data = account_info["account_data"]
        
        # Extract relevant information from account data
        owner = data.get("account", {}).get("owner", "Unknown")
        executable = data.get("account", {}).get("executable", False)
        space = data.get("account", {}).get("space", 0)
        
        # Create a basic synthetic IDL structure
        synthetic_idl = {
            "version": "0.1.0",
            "name": f"program_{program_id[:8]}",
            "metadata": {
                "program_id": program_id,
                "owner": owner,
                "executable": executable,
                "space": space
            },
            "instructions": [
                {
                    "name": "instruction1",
                    "accounts": [
                        {
                            "name": "account1",
                            "isMut": True,
                            "isSigner": False
                        }
                    ],
                    "args": [
                        {
                            "name": "amount",
                            "type": "u64"
                        }
                    ]
                }
            ],
            "accounts": [
                {
                    "name": "ProgramAccount",
                    "type": {
                        "kind": "struct",
                        "fields": [
                            {
                                "name": "data",
                                "type": "bytes"
                            }
                        ]
                    }
                }
            ],
            "errors": [],
            "types": []
        }
        
        return {
            "program_id": program_id,
            "idl": synthetic_idl
        }
    except Exception as e:
        print(f"Error synthesizing IDL for {account_info['program_id']}: {str(e)}")
        return None

def fetch_program_data(program_id):
    """Fetch program binary data using solana CLI"""
    try:
        subprocess.run(
            ["solana", "program", "dump", program_id, f"{program_id}.bin"],
            check=True, capture_output=True
        )
        
        # Read first 1000 bytes of the binary as a sample (full binary might be too large)
        with open(f"{program_id}.bin", "rb") as f:
            binary_data = f.read(1000)
        
        # Convert to hex representation
        hex_data = binary_data.hex()
        
        # Clean up
        os.remove(f"{program_id}.bin")
        
        return hex_data
    except Exception as e:
        print(f"Failed to fetch program data for {program_id}: {str(e)}")
        return None

def create_training_data(idls, output_file="training_data.jsonl"):
    """Create training data for fine-tuning"""
    print("Creating training data for fine-tuning")
    
    records = []
    for idl_info in tqdm(idls):
        program_id = idl_info["program_id"]
        idl = idl_info["idl"]
        
        # Get binary data (or a sample of it)
        binary_data = fetch_program_data(program_id)
        if not binary_data:
            print(f"Skipping {program_id} due to missing binary data")
            continue
        
        # Create the prompt (input) and completion (output)
        prompt = f"Generate the IDL for the following Solana program. Here's a sample of the program binary data in hex format:\n{binary_data[:200]}...\nProgram ID: {program_id}"
        completion = json.dumps(idl, indent=2)
        
        # Format for OpenAI fine-tuning
        record = {
            "messages": [
                {"role": "system", "content": "You are an expert at analyzing Solana program binaries and generating Interface Definition Language (IDL) specifications."},
                {"role": "user", "content": prompt},
                {"role": "assistant", "content": completion}
            ]
        }
        records.append(record)
    
    # Save as JSONL
    with open(output_file, 'w') as f:
        for record in records:
            f.write(json.dumps(record) + '\n')
    
    print(f"Created {len(records)} training examples in {output_file}")
    return output_file

def validate_training_file(file_path):
    """Validate the training file format"""
    try:
        with open(file_path, 'r') as f:
            for i, line in enumerate(f):
                try:
                    json.loads(line)
                except json.JSONDecodeError:
                    print(f"Error in line {i+1}: Invalid JSON")
                    return False
        return True
    except Exception as e:
        print(f"Error validating training file: {str(e)}")
        return False

def finetune_model(training_file, model="4o-mini-2024-07-18"):
    """Fine-tune an OpenAI model"""
    print(f"Fine-tuning {model} with {training_file}")
    
    if not validate_training_file(training_file):
        print("Training file validation failed. Please check the format.")
        return
    
    try:
        # Upload file using the OpenAI v1.0+ API
        with open(training_file, "rb") as file:
            upload_response = client.files.create(
                file=file,
                purpose="fine-tune"
            )
        file_id = upload_response.id
        print(f"File uploaded with ID: {file_id}")
        
        # Create fine-tuning job with hyperparameters
        response = client.fine_tuning.jobs.create(
            training_file=file_id,
            model=model,
            suffix=f"solana-idl-generator-{datetime.now().strftime('%Y%m%d')}"
        )
        
        job_id = response.id
        print(f"Fine-tuning job created with ID: {job_id}")
        print(f"You can check the status with: python -c \"import openai; client = openai.OpenAI(); print(client.fine_tuning.jobs.retrieve('{job_id}'))\"")
        
        return job_id
    except Exception as e:
        print(f"Error in fine-tuning: {str(e)}")
        return None

def collect_similar_programs(magnet_results_file="magnet-cli/output/analysis.json"):
    """Process magnet-cli results to collect similar programs"""
    try:
        if not os.path.exists(magnet_results_file):
            print(f"Magnet results file {magnet_results_file} not found")
            return []
        
        program_ids = []
        with open(magnet_results_file, 'r') as f:
            for line in f:
                try:
                    data = json.loads(line)
                    program_ids.append(data["program_addr"])
                except json.JSONDecodeError:
                    print(f"Error parsing line in magnet results: {line}")
                except KeyError:
                    print(f"Missing program_addr in line: {line}")
        
        # Remove duplicates and return
        return list(set(program_ids))
    except Exception as e:
        print(f"Error processing magnet results: {str(e)}")
        return []

def fetch_additional_idls(program_ids):
    """Fetch IDLs for additional similar programs"""
    # Use the Node.js fetchIdl function through subprocess for compatibility
    print(f"Fetching IDLs for {len(program_ids)} similar programs")
    success_count = 0
    
    # Create a small JavaScript program to fetch one IDL at a time
    with open('fetch_single_idl.js', 'w') as f:
        f.write("""
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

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

// Create output directory if it doesn't exist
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

// Get program ID from command line
const programId = process.argv[2];
if (!programId) {
  console.error('Program ID is required');
  process.exit(1);
}

// Execute the fetch
fetchIdl(programId)
  .then(success => {
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
""")
    
    for program_id in tqdm(program_ids):
        try:
            result = subprocess.run(
                ["node", "fetch_single_idl.js", program_id],
                capture_output=True,
                text=True
            )
            if result.returncode == 0:
                success_count += 1
            else:
                print(f"Failed to fetch IDL for {program_id}: {result.stderr}")
        except Exception as e:
            print(f"Error fetching IDL for {program_id}: {str(e)}")
    
    # Clean up
    if os.path.exists('fetch_single_idl.js'):
        os.remove('fetch_single_idl.js')
    
    print(f"Successfully fetched {success_count} additional IDLs")

def main():
    parser = argparse.ArgumentParser(description='Fine-tune OpenAI model for IDL generation')
    parser.add_argument('--collect-only', action='store_true', help='Only collect IDLs without fine-tuning')
    parser.add_argument('--model', type=str, default='4o-mini-2024-07-18', help='OpenAI model to fine-tune')
    parser.add_argument('--idl-dir', type=str, default='idl_data', help='Directory containing IDL files')
    args = parser.parse_args()
    
    # Step 1: Collect IDLs and account data from our initial fetching
    idls, account_data = collect_idls_and_accounts(args.idl_dir)
    
    # Step 2: Try to fetch actual IDLs using Anchor for programs we only have account data for
    if len(idls) == 0 and len(account_data) > 0:
        print(f"No IDLs found, but {len(account_data)} account data files found. Attempting to fetch IDLs...")
        
        # First attempt to directly fetch IDLs using Anchor
        for acc_data in account_data:
            program_id = acc_data["program_id"]
            print(f"Attempting to fetch IDL for {program_id} using Anchor...")
            
            try:
                # Try to fetch using anchor directly
                result = subprocess.run(
                    ["anchor", "idl", "fetch", program_id, "--provider.cluster", "https://api.mainnet-beta.solana.com"],
                    capture_output=True,
                    text=True
                )
                
                if result.returncode == 0:
                    # Successfully fetched IDL
                    idl_data = json.loads(result.stdout)
                    idl_file_path = os.path.join(args.idl_dir, f"{program_id}.json")
                    
                    with open(idl_file_path, 'w') as f:
                        json.dump(idl_data, f, indent=2)
                    
                    print(f"Successfully fetched IDL for {program_id}")
                    idls.append({
                        "program_id": program_id,
                        "idl": idl_data
                    })
                else:
                    print(f"Failed to fetch IDL for {program_id}. Error: {result.stderr}")
                    # If Anchor fetch fails, synthesize IDL
                    synthetic_idl = synthesize_idl_from_account(acc_data)
                    if synthetic_idl:
                        idls.append(synthetic_idl)
                        print(f"Synthesized IDL for {program_id}")
            except Exception as e:
                print(f"Error fetching IDL for {program_id}: {str(e)}")
                # If any error occurs, fall back to synthesizing IDL
                synthetic_idl = synthesize_idl_from_account(acc_data)
                if synthetic_idl:
                    idls.append(synthetic_idl)
                    print(f"Synthesized IDL for {program_id}")
        
        print(f"Process complete. Have {len(idls)} IDLs for training.")
    
    # Step 3: Process magnet-cli results to find similar programs
    similar_programs = collect_similar_programs()
    print(f"Found {len(similar_programs)} similar programs")
    
    # Step 4: Fetch IDLs for similar programs to expand dataset
    fetch_additional_idls(similar_programs)
    
    # Step 5: Collect again after fetching additional IDLs
    idls, new_account_data = collect_idls_and_accounts(args.idl_dir)
    
    # Step 6: Synthesize additional IDLs if needed
    if len(new_account_data) > len(account_data):
        print(f"Found {len(new_account_data) - len(account_data)} new account data files. Synthesizing additional IDLs...")
        # Only process new account data we haven't seen before
        for acc_data in new_account_data:
            if acc_data not in account_data:
                synthetic_idl = synthesize_idl_from_account(acc_data)
                if synthetic_idl and synthetic_idl not in idls:
                    idls.append(synthetic_idl)
    
    if args.collect_only:
        print(f"Collection complete. Found {len(idls)} IDLs. Skipping fine-tuning.")
        return
    
    if len(idls) == 0:
        print("No IDLs found to train with. Exiting.")
        return
    
    # Step 7: Create training data
    training_file = create_training_data(idls)
    
    # Step 8: Fine-tune the model
    if len(idls) >= 10:  # Need at least 10 examples for fine-tuning
        job_id = finetune_model(training_file, args.model)
        if job_id:
            print(f"Fine-tuning job started with ID: {job_id}")
            print(f"IDL Generation model fine-tuning process completed successfully")
    else:
        print(f"Not enough IDL examples for fine-tuning. Found {len(idls)}, need at least 10.")

if __name__ == "__main__":
    main()
