# Testing Your Finetuned IDL Generator Model

This guide explains how to use the `test_model_on_magnet_results.py` script to test your finetuned model on Solana programs.

## Fine-tuning Hyperparameters

The model is fine-tuned with the following hyperparameters:
- **Method**: Supervised fine-tuning
- **Batch size**: 32 (controls how many examples are processed at once)
- **Model**: By default `4o-mini-2024-07-18`, but customizable via `--model` parameter

## Prerequisites

- A completed fine-tuning job (obtain the model ID using `check_finetuning_status.py`)
- Python environment with required packages installed
- Solana CLI tools configured

## Basic Usage

The script allows you to test your finetuned model on multiple Solana programs at once:

```bash
python test_model_on_magnet_results.py YOUR_FINETUNED_MODEL_ID
```

Replace `YOUR_FINETUNED_MODEL_ID` with your actual model ID (e.g., `ft:gpt-4o-mini-2024-07-18:my-org:custom-model-name:abc123`).

## Testing with Specific Program IDs

If you want to test the model on specific program IDs:

```bash
python test_model_on_magnet_results.py YOUR_FINETUNED_MODEL_ID --program-ids "id1,id2,id3"
```

For example, using program IDs from your idl_data directory:

```bash
python test_model_on_magnet_results.py YOUR_FINETUNED_MODEL_ID --program-ids "CndyV3LdqHUfDLmE5naZjVN8rBZz4tqhdefbAnjHG3JR,CMZYPASGWeTz7RNGHaRJfCq2XQ5pYK6nDvVQxzkH51zb"
```

## Testing with magnet-cli Output

The script can automatically extract program IDs from the magnet-cli output directory:

```bash
python test_model_on_magnet_results.py YOUR_FINETUNED_MODEL_ID --magnet-dir "magnet-cli/output"
```

## Additional Options

- `--output-dir DIR`: Specify where to save the generated IDLs (default: `idl_output`)
- `--sample N`: Test on a random sample of N programs instead of all discovered programs
- `--magnet-dir DIR`: Change the directory to scan for magnet-cli output (default: `magnet-cli/output`)

## Example Workflow

1. Check your fine-tuning job status to get the model ID:
   ```bash
   python check_finetuning_status.py YOUR_JOB_ID
   ```

2. Test the model on a few specific programs:
   ```bash
   python test_model_on_magnet_results.py YOUR_FINETUNED_MODEL_ID --program-ids "CndyV3LdqHUfDLmE5naZjVN8rBZz4tqhdefbAnjHG3JR,CMZYPASGWeTz7RNGHaRJfCq2XQ5pYK6nDvVQxzkH51zb"
   ```

3. Examine the generated IDLs in the `idl_output` directory

4. For larger scale testing, use the magnet-cli output or a larger set of program IDs

## Troubleshooting

- If you see "No program IDs found" when using magnet-cli output, check if the directory exists and contains JSON files with program IDs
- If IDL generation fails for specific programs, check the error messages for details (e.g., program might not be available on-chain)
