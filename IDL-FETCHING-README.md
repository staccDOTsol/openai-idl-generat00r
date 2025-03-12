# Solana IDL Fetching and Training Pipeline

This repository contains tools for automatically fetching Instruction Data Language (IDL) information from Solana program accounts and preparing them for model fine-tuning.

## Overview

The pipeline consists of several scripts that work together to:

1. Read a list of Solana program IDs (public keys) from `magnet-cli/output/program_list.txt`
2. Fetch account data for each program using `solana account` CLI command
3. Extract IDL information if present in the account data
4. Prepare the extracted IDLs for model fine-tuning

## Prerequisites

- Node.js
- Python 3.6+
- Solana CLI tools
- Solana wallet configured for RPC access

## Files

- `fetch_idl_from_list.js`: Node.js script that reads program IDs and fetches their account data sequentially
- `fetch_idl_from_list_parallel.js`: Parallel version that processes multiple program IDs simultaneously for faster execution
- `fetch_idl_anchor.js`: Enhanced version that tries to fetch IDLs using Anchor first, then falls back to account data extraction
- `prepare_idl_training_data.py`: Python script to convert IDL data to training format
- `fetch_and_train_idl.sh`: Bash script to orchestrate the full pipeline

## Usage

1. Ensure your `magnet-cli/output/program_list.txt` file contains Solana program IDs, one per line.

2. Run the full pipeline:
   ```
   ./fetch_and_train_idl.sh
   ```

   This will:
   - Fetch account data for all programs
   - Extract IDLs where available
   - Prepare training data
   - Run the fine-tuning process

3. Alternatively, you can run individual steps:
   ```
   # Just fetch IDL data
   node fetch_idl_from_list.js
   
   # Just prepare training data (after fetch is complete)
   python prepare_idl_training_data.py
   ```

## Outputs

- `idl_data/`: Directory containing raw account data and extracted IDLs
- `idl_training_data.json`: Consolidated IDL data
- `training_data.jsonl`: Training data in JSONL format for fine-tuning

## Workflow Details

1. **IDL Fetching**:
   - Each program ID from the input list is processed
   - Account data is fetched using `solana account` and saved to `idl_data/<program_id>_account.json`
   - If IDL data is detected in the account, it's parsed and saved as `idl_data/<program_id>.json`

2. **Training Data Preparation**:
   - Extracted IDLs are consolidated into `idl_training_data.json`
   - Data is converted to training format in `training_data.jsonl`

3. **Fine-tuning**:
   - The `run_idl_finetuning.sh` script uses the training data to fine-tune the model

## Troubleshooting

- If you encounter rate limiting issues, modify the delay in `fetch_idl_from_list.js`
- If an IDL can't be parsed from account data, the script will log this and continue with other programs
- Check account data format if you see unexpected parsing errors

## Note

This process extracts IDLs that are directly stored in program accounts. Some programs may not store their IDL on-chain, or may store it in a different format or location.
