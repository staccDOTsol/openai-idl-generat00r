#!/bin/bash
set -e

echo "Starting IDL fetch and training process..."

# Step 1: Fetch IDL data
echo "Step 1: Fetching IDL data from program list (using Anchor first, then fallback)..."
node fetch_idl_anchor.js

# Step 2: Check if training data was created successfully
if [ ! -f "./idl_training_data.json" ]; then
    echo "Error: Failed to create training data file!"
    exit 1
fi

# Step 3: Format the training data for fine-tuning
echo "Step 3: Formatting training data for fine-tuning..."
python3 prepare_idl_training_data.py

# Step 4: Train the model
echo "Step 4: Starting fine-tuning process..."
./run_idl_finetuning.sh

echo "All done! The model has been trained on the fetched IDL data."
