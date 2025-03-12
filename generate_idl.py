#!/usr/bin/env python3
import os
import json
import argparse
import subprocess
from openai import OpenAI
from tqdm import tqdm

# This script uses a fine-tuned OpenAI model to generate IDLs from program binaries

# Set up OpenAI client with API key
openai_api_key = os.getenv("OPENAI_API_KEY")
if not openai_api_key:
    raise ValueError("OPENAI_API_KEY environment variable not set")

client = OpenAI(api_key=openai_api_key)

def fetch_program_binary(program_id, output_file=None):
    """Fetch the binary data for a Solana program"""
    print(f"Fetching program binary for {program_id}")
    
    if not output_file:
        output_file = f"{program_id}.bin"
    
    try:
        subprocess.run(
            ["solana", "program", "dump", program_id, output_file],
            check=True, capture_output=True
        )
        
        print(f"Binary saved to {output_file}")
        return output_file
    except Exception as e:
        print(f"Error fetching program binary: {str(e)}")
        return None

def read_binary_sample(binary_file, max_bytes=1000):
    """Read a sample of the binary file and convert to hex"""
    try:
        with open(binary_file, "rb") as f:
            binary_data = f.read(max_bytes)
        
        # Convert to hex representation
        hex_data = binary_data.hex()
        return hex_data
    except Exception as e:
        print(f"Error reading binary file: {str(e)}")
        return None

def generate_idl(program_id, binary_sample, model_id):
    """Generate IDL using the fine-tuned model"""
    print(f"Generating IDL for program {program_id}")
    
    try:
        messages = [
            {"role": "system", "content": "You are an expert at analyzing Solana program binaries and generating Interface Definition Language (IDL) specifications."},
            {"role": "user", "content": f"Generate the IDL for the following Solana program. Here's a sample of the program binary data in hex format:\n{binary_sample[:200]}...\nProgram ID: {program_id}"}
        ]
        
        response = client.chat.completions.create(
            model=model_id,
            messages=messages,
            temperature=0.1,  # Lower temperature for more deterministic output
            max_tokens=16000   # Allow enough tokens for larger IDLs
        )
        
        idl_json = response.choices[0].message.content
        
        # Try to parse as JSON to validate
        try:
            parsed_idl = json.loads(idl_json)
            return parsed_idl
        except json.JSONDecodeError:
            # If not valid JSON, try to extract JSON from markdown code blocks
            import re
            json_pattern = r"```(?:json)?\n([\s\S]*?)\n```"
            matches = re.findall(json_pattern, idl_json)
            if matches:
                return json.loads(matches[0])
            else:
                print("Warning: Generated IDL is not valid JSON")
                return idl_json
            
    except Exception as e:
        print(f"Error generating IDL: {str(e)}")
        return None

def save_idl(idl, output_file):
    """Save the generated IDL to a file"""
    try:
        with open(output_file, 'w') as f:
            if isinstance(idl, str):
                f.write(idl)
            else:
                json.dump(idl, f, indent=2)
        
        print(f"IDL saved to {output_file}")
        return True
    except Exception as e:
        print(f"Error saving IDL: {str(e)}")
        return False

def validate_program_id(program_id):
    """Validate that the input is a valid Solana program ID"""
    if len(program_id) != 43 and len(program_id) != 44:
        return False
    
    # Check for base58 characters
    for char in program_id:
        if char not in "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz":
            return False
    
    return True

def main():
    parser = argparse.ArgumentParser(description='Generate IDL from Solana program binary using a fine-tuned model')
    parser.add_argument('program_id', type=str, help='Solana program ID')
    parser.add_argument('--model', type=str, help='Fine-tuned model ID (format: ft:4o-mini-2024-07-18:my-org:custom-model-name:id)')
    parser.add_argument('--output', type=str, help='Output file for the generated IDL (default: program_id.json)')
    parser.add_argument('--binary', type=str, help='Path to existing binary file (will fetch from chain if not provided)')
    args = parser.parse_args()
    
    # Validate program ID
    if not validate_program_id(args.program_id):
        print(f"Error: {args.program_id} does not appear to be a valid Solana program ID")
        return
    
    # Set default output file if not provided
    if not args.output:
        args.output = f"{args.program_id}.json"
    
    # Get binary data
    binary_file = args.binary
    if not binary_file:
        binary_file = fetch_program_binary(args.program_id)
        if not binary_file:
            return
    
    # Read binary sample
    binary_sample = read_binary_sample(binary_file)
    if not binary_sample:
        return
    
    # Generate IDL
    idl = generate_idl(args.program_id, binary_sample, args.model)
    if not idl:
        return
    
    # Save IDL
    save_idl(idl, args.output)
    
    print(f"IDL generation for {args.program_id} completed successfully")

if __name__ == "__main__":
    main()
