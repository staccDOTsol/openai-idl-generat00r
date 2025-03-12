#!/usr/bin/env python3
import os
import sys
import argparse
from openai import OpenAI

# This script checks the status of a fine-tuning job

def main():
    parser = argparse.ArgumentParser(description='Check the status of an OpenAI fine-tuning job')
    parser.add_argument('job_id', help='Fine-tuning job ID')
    args = parser.parse_args()
    
    # Set up OpenAI client with API key
    openai_api_key = os.getenv("OPENAI_API_KEY")
    if not openai_api_key:
        print("Error: OPENAI_API_KEY environment variable not set")
        print("Please set it by running: export OPENAI_API_KEY=your_api_key_here")
        sys.exit(1)
    
    client = OpenAI(api_key=openai_api_key)
    
    try:
        # Retrieve the fine-tuning job
        job = client.fine_tuning.jobs.retrieve(args.job_id)
        
        # Print job details
        print(f"Job ID: {job.id}")
        print(f"Status: {job.status}")
        print(f"Model: {job.model}")
        print(f"Fine-tuned model: {job.fine_tuned_model}")
        print(f"Created at: {job.created_at}")
        print(f"Finished at: {job.finished_at}")
        print(f"Training file: {job.training_file}")
        
        # Print more detailed information depending on the status
        if job.status == 'succeeded':
            print(f"\nSuccess! Your fine-tuned model ID is: {job.fine_tuned_model}")
            print("\nYou can use this model with:")
            print(f"python generate_idl.py <PROGRAM_ID> --model {job.fine_tuned_model}")
        elif job.status == 'failed':
            print(f"\nFailed: {job.error}")
        elif job.status in ['validating_files', 'queued', 'running']:
            print("\nThe job is still in progress. Check again later.")
            
            if hasattr(job, 'training_metrics') and job.training_metrics:
                print("\nTraining metrics:")
                print(f"Tokens trained: {job.training_metrics.tokens}")
                print(f"Epochs trained: {job.training_metrics.epochs_trained}")
        
    except Exception as e:
        print(f"Error retrieving fine-tuning job: {str(e)}")
        sys.exit(1)

if __name__ == "__main__":
    main()
