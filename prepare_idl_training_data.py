#!/usr/bin/env python3
"""
Script to convert IDL JSON data to the appropriate format for fine-tuning.
Takes the idl_training_data.json file and converts it to JSONL format.
"""

import json
import argparse
import os
from typing import Dict, List, Any


def convert_to_training_format(raw_data: List[Dict[str, Any]], output_path: str) -> None:
    """
    Convert raw IDL data to the training format required for fine-tuning.
    
    Args:
        raw_data: List of dictionaries containing program_id and idl data
        output_path: Path to save the JSONL training data
    """
    training_examples = []
    
    for item in raw_data:
        program_id = item.get('program_id', '')
        idl = item.get('idl', {})
        
        # Create training example with appropriate structure
        # Here we create a prompt-completion pair format used by most fine-tuning systems
        training_example = {
            "prompt": f"Generate an IDL for the Solana program with ID: {program_id}\n\n",
            "completion": json.dumps(idl, indent=2)
        }
        
        training_examples.append(training_example)
    
    # Write to JSONL format - one JSON object per line
    with open(output_path, 'w') as f:
        for example in training_examples:
            f.write(json.dumps(example) + '\n')
    
    print(f"Successfully converted {len(training_examples)} examples to training format at {output_path}")


def main():
    parser = argparse.ArgumentParser(description='Prepare IDL data for fine-tuning')
    parser.add_argument('--input', default='idl_training_data.json', help='Input JSON file with raw IDL data')
    parser.add_argument('--output', default='training_data.jsonl', help='Output JSONL file for training')
    args = parser.parse_args()
    
    if not os.path.exists(args.input):
        print(f"Error: Input file {args.input} not found!")
        return
    
    # Load raw IDL data
    with open(args.input, 'r') as f:
        raw_data = json.load(f)
    
    # Convert to training format
    convert_to_training_format(raw_data, args.output)
    
    print(f"Training data prepared and saved to {args.output}")
    print("You can now proceed with the fine-tuning process.")


if __name__ == "__main__":
    main()
