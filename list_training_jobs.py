#!/usr/bin/env python3
import os
import sys
import argparse
from datetime import datetime
from openai import OpenAI
from tabulate import tabulate

def main():
    parser = argparse.ArgumentParser(description='List all OpenAI fine-tuning jobs')
    parser.add_argument('--limit', type=int, default=10, help='Maximum number of jobs to display')
    parser.add_argument('--all', action='store_true', help='Show all jobs (overrides limit)')
    parser.add_argument('--status', type=str, help='Filter by status (e.g., succeeded, failed, running)')
    parser.add_argument('--format', choices=['table', 'json'], default='table', 
                        help='Output format (table or json)')
    args = parser.parse_args()
    
    # Set up OpenAI client with API key
    openai_api_key = os.getenv("OPENAI_API_KEY")
    if not openai_api_key:
        print("Error: OPENAI_API_KEY environment variable not set")
        print("Please set it by running: export OPENAI_API_KEY=your_api_key_here")
        sys.exit(1)
    
    client = OpenAI(api_key=openai_api_key)
    
    try:
        # Default parameters
        params = {'limit': 100 if args.all else args.limit}
        
        # Add status filter if provided
        if args.status:
            params['status'] = args.status
        
        # Retrieve fine-tuning jobs
        jobs = client.fine_tuning.jobs.list(**params)
        
        if args.format == 'json':
            # Output as JSON
            import json
            jobs_data = [job.model_dump() for job in jobs.data]
            print(json.dumps(jobs_data, indent=2))
        else:
            # Output as table
            if not jobs.data:
                print("No fine-tuning jobs found.")
                return
            
            # Prepare table data
            table_data = []
            for job in jobs.data:
                # Format timestamps
                created_at = datetime.fromtimestamp(job.created_at).strftime('%Y-%m-%d %H:%M:%S')
                finished_at = datetime.fromtimestamp(job.finished_at).strftime('%Y-%m-%d %H:%M:%S') if job.finished_at else 'In progress'
                
                # Handle fine-tuned model field (might be None for jobs in progress)
                fine_tuned_model = job.fine_tuned_model if job.fine_tuned_model else 'N/A'
                
                # Format training file path (just the ID)
                training_file = job.training_file
                
                row = [
                    job.id,
                    job.status,
                    job.model,
                    fine_tuned_model,
                    created_at,
                    finished_at,
                    training_file
                ]
                table_data.append(row)
            
            # Display table
            headers = ["Job ID", "Status", "Base Model", "Fine-tuned Model", "Created At", "Finished At", "Training File"]
            print(tabulate(table_data, headers=headers, tablefmt="grid"))
            
            # Print summary
            print(f"\nTotal jobs: {len(jobs.data)}")
            if args.status:
                print(f"Filtered by status: {args.status}")
            
            # Add usage instructions
            print("\nTo check a specific job's details:")
            print("python check_finetuning_status.py <JOB_ID>")
            
    except Exception as e:
        print(f"Error retrieving fine-tuning jobs: {str(e)}")
        sys.exit(1)

if __name__ == "__main__":
    main()
