#!/bin/bash
set -e

# Solana IDL Generator Fine-Tuning Script
# This script automates the process of fetching IDLs, analyzing programs,
# and fine-tuning an OpenAI model

echo "=== Solana IDL Generator Fine-Tuning ==="
echo ""

# Check for OpenAI API key
if [ -z "$OPENAI_API_KEY" ]; then
  echo "Error: OPENAI_API_KEY environment variable is not set"
  echo "Please set it by running: export OPENAI_API_KEY=your_api_key_here"
  exit 1
fi

# Make sure directories exist
mkdir -p idl_data
mkdir -p magnet-cli/output

# Step 1: Build magnet-cli if needed
echo "=== Building magnet-cli ==="
if [ ! -f "magnet-cli/target/release/magnet-cli" ]; then
  echo "Building magnet-cli..."
  (cd magnet-cli && cargo build --release)
  echo "Build complete!"
else
  echo "magnet-cli already built, skipping"
fi

# Step 2: Check for Solana CLI
if ! command -v solana &> /dev/null; then
  echo "Error: Solana CLI is not installed"
  echo "Please install it from https://docs.solana.com/cli/install-solana-cli-tools"
  exit 1
fi

# Step 3: Install Python dependencies
echo ""
echo "=== Installing Python Dependencies ==="
pip3 install -r requirements.txt
echo ""

# Step 4: Check for Anchor CLI
if ! command -v anchor &> /dev/null; then
  echo "Warning: Anchor CLI is not installed"
  echo "Some IDL fetching methods may not work without it"
  echo "Consider installing it: https://project-serum.github.io/anchor/getting-started/installation.html"
fi

# Step 5: Configure Solana CLI for mainnet
echo ""
echo "=== Configuring Solana CLI ==="
echo ""

# Step 6: Fetch IDLs
echo "=== Fetching Candy Machine IDL and similar programs ==="
node fetch_idl.js
echo ""

# Step 7: Run fine-tuning process
echo "=== Starting Fine-Tuning Process ==="
echo "This will create a training dataset and start the fine-tuning process with OpenAI"
echo ""

# Allow user to choose collect-only or full fine-tuning
read -p "Run collection only without fine-tuning? (y/n): " collection_only
if [ "$collection_only" = "y" ]; then
  python3 finetune_idl_generator.py --collect-only
else
  # Ask which model to use
  read -p "Which OpenAI model to fine-tune (default: gpt-4o-mini-2024-07-18): " model
  if [ -z "$model" ]; then
    model="gpt-4o-mini-2024-07-18"
  fi
  
  echo "Starting fine-tuning with model: $model"
  python3 finetune_idl_generator.py --model "$model"
fi

echo ""
echo "=== Process Complete ==="
echo "Check the output logs for details on the fine-tuning job."
echo "Once fine-tuning is complete, you can use the model to generate IDLs from program binaries."
