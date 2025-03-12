#!/usr/bin/env python3
import os
import json
import argparse
import subprocess
from pathlib import Path
from tqdm import tqdm
import glob

# This script scans magnet-cli output, extracts program IDs, and tests the finetuned model on them

def collect_program_ids_from_magnet(magnet_dir="magnet-cli/output"):
    """Collect all program IDs from magnet-cli analysis files"""
    print(f"Scanning directory: {magnet_dir}")
    
    # Check if directory exists
    if not os.path.exists(magnet_dir):
        print(f"Warning: Directory {magnet_dir} does not exist.")
        return []
    
    # Find all JSON files in the directory
    json_files = glob.glob(f"{magnet_dir}/**/*.json", recursive=True)
    print(f"Found {len(json_files)} JSON files")
    
    program_ids = set()
    
    for file_path in json_files:
        try:
            print(f"Processing file: {file_path}")
            
            # Handle different file formats
            if Path(file_path).name == "analysis.json":
                # Each line is a separate JSON object
                with open(file_path, 'r') as f:
                    for line in f:
                        try:
                            data = json.loads(line)
                            if "program_addr" in data:
                                program_ids.add(data["program_addr"])
                        except json.JSONDecodeError:
                            print(f"Error parsing line in {file_path}")
            else:
                # Try to load as a single JSON object
                with open(file_path, 'r') as f:
                    data = json.load(f)
                    
                    # Extract program IDs based on different formats
                    if isinstance(data, list):
                        for item in data:
                            if isinstance(item, dict) and "program_addr" in item:
                                program_ids.add(item["program_addr"])
                    elif isinstance(data, dict):
                        # Look for program IDs in different possible locations
                        if "program_addr" in data:
                            program_ids.add(data["program_addr"])
                        elif "programs" in data and isinstance(data["programs"], list):
                            for program in data["programs"]:
                                if isinstance(program, dict) and "address" in program:
                                    program_ids.add(program["address"])
        except Exception as e:
            print(f"Error processing {file_path}: {str(e)}")
    
    # Convert set to list to ensure we have unique program IDs
    unique_program_ids = list(program_ids)
    print(f"Collected {len(unique_program_ids)} unique program IDs")
    return unique_program_ids

def test_model_on_programs(program_ids, model_id, output_dir="idl_output", sample_size=None):
    """Generate IDLs for all collected program IDs using the finetuned model"""
    print(f"Testing model {model_id} on collected programs")
    
    # Create output directory if it doesn't exist
    os.makedirs(output_dir, exist_ok=True)
    
    # Limit the number of programs if sample_size is specified
    if sample_size and sample_size < len(program_ids):
        print(f"Using a sample of {sample_size} programs")
        import random
        program_ids = random.sample(program_ids, sample_size)
    
    success_count = 0
    failed_count = 0
    
    for program_id in tqdm(program_ids):
        output_file = os.path.join(output_dir, f"{program_id}.json")
        
        try:
            # Skip if output file already exists
            if os.path.exists(output_file):
                print(f"IDL for {program_id} already exists, skipping")
                success_count += 1
                continue
            
            # Generate IDL using the script
            result = subprocess.run(
                ["python", "generate_idl.py", program_id, "--model", model_id, "--output", output_file],
                capture_output=True,
                text=True
            )
            
            if result.returncode == 0:
                print(f"Successfully generated IDL for {program_id}")
                success_count += 1
            else:
                print(f"Failed to generate IDL for {program_id}")
                print(f"Error: {result.stderr}")
                failed_count += 1
        except Exception as e:
            print(f"Error processing {program_id}: {str(e)}")
            failed_count += 1
    
    print(f"\nTesting complete!")
    print(f"Successfully generated IDLs: {success_count}")
    print(f"Failed: {failed_count}")
    
    return success_count, failed_count

def main():
    parser = argparse.ArgumentParser(description='Test fine-tuned model on programs from magnet-cli output')
    parser.add_argument('model_id', type=str, help='Fine-tuned model ID (e.g., ft:4o-mini-2024-07-18:my-org:custom-model-name:id)')
    parser.add_argument('--magnet-dir', type=str, default='magnet-cli/output', help='Directory containing magnet-cli output')
    parser.add_argument('--output-dir', type=str, default='idl_output', help='Directory to save generated IDLs')
    parser.add_argument('--sample', type=int, help='Number of programs to sample for testing (default: all)')
    parser.add_argument('--program-ids', type=str, help='Optional comma-separated list of program IDs to test directly')
    args = parser.parse_args()
    
    # If program IDs are directly provided, use those
    if args.program_ids:
        print("Using directly provided program IDs")
        program_ids = [pid.strip() for pid in args.program_ids.split(',')]
    else:
        # Otherwise collect program IDs from magnet-cli output
        print(f"Collecting program IDs from {args.magnet_dir}")
        program_ids = collect_program_ids_from_magnet(args.magnet_dir)
    
    # Step 2: Test the model on collected programs
    if not program_ids:
        print("No program IDs found. Please check the magnet-cli output directory.")
        return
    
    test_model_on_programs(
        program_ids, 
        args.model_id, 
        args.output_dir,
        args.sample
    )

if __name__ == "__main__":
    main()
