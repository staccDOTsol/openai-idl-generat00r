<a href="https://fullstacc.fun"><img src="https://fullstacc.fun/hero.svg" alt="FullStacc Radio — Night Shift 24/7. Listen live." width="100%"></a>

▶ **[Listen live — FullStacc Radio 24/7](https://fullstacc.fun)** · [Embed the player](https://fullstacc.fun/embed) · [Stream URL](https://fullstacc.fun/stream)

---

# Solana IDL Generator Fine-Tuning

This project fine-tunes an OpenAI model to generate Interface Definition Language (IDL) specifications from compiled Solana program binaries. It uses a combination of tools to:

1. Fetch IDLs from existing Solana programs (with a focus on Candy Machine programs)
2. Find similar programs using the magnet-cli tool
3. Create a training dataset
4. Fine-tune an OpenAI model

## Prerequisites

- Node.js
- Python 3.8+
- Solana CLI tools
- Anchor CLI (for IDL fetching)
- OpenAI API key
- Rust (for magnet-cli)

## Setup

1. Make sure the Solana CLI is installed and configured:
   ```
   solana config set --url mainnet-beta
   ```

2. Set up your OpenAI API key:
   ```
   export OPENAI_API_KEY=your_api_key_here
   ```

3. Build the magnet-cli tool:
   ```
   cd magnet-cli && cargo build --release
   ```

## Usage

### Step 1: Fetch Initial IDLs

First, fetch the IDL for the Candy Machine program (used as a reference):

```bash
node fetch_idl.js
```

This script will:
- Fetch IDLs for multiple Candy Machine program variants (cndyAnrLdpjq1Ssp1z8xxDsB8dxe7u4HL5Nxi2K5WXZ, cndy3Z4yapfJBmL3ShUp5exZKqR3z33thTzeNMm2gRZ, CMZYPASGWeTz7RNGHaRJfCq2XQ5pYK6nDvVQxzkH51zb, CndyV3LdqHUfDLmE5naZjVN8rBZz4tqhdefbAnjHG3JR)
- Save it to the `idl_data` directory
- Use magnet-cli to find similar programs
- Generate a report of similar programs

### Step 2: Fine-tune the Model

After fetching initial IDLs and analyzing similar programs, use the Python script to fine-tune an OpenAI model:

```bash
python finetune_idl_generator.py
```

This script will:
- Collect all IDLs from the `idl_data` directory
- Find similar programs based on magnet-cli analysis
- Fetch IDLs for those similar programs to expand the dataset
- Create training data in the format required by OpenAI
- Upload and start the fine-tuning process

### Options

You can run the fine-tuning script with additional options:

```bash
# Only collect IDLs without starting fine-tuning
python finetune_idl_generator.py --collect-only

# Specify a different OpenAI model to fine-tune
python finetune_idl_generator.py --model gpt-4

# Specify a different directory for IDL files
python finetune_idl_generator.py --idl-dir /path/to/idls
```

## How It Works

1. **IDL Fetching**: We use Anchor's CLI to fetch IDLs for Solana programs, starting with the Candy Machine program.

2. **Program Similarity Analysis**: The magnet-cli tool analyzes on-chain data to find programs similar to our reference program (Candy Machine).

3. **Training Data Creation**: We create a dataset by pairing program binary samples with their corresponding IDLs.

4. **Fine-tuning**: We fine-tune an OpenAI model using this dataset to teach it how to generate IDLs from binary data.

## Use Cases

The fine-tuned model can be used to:
- Generate IDLs for programs that don't have published IDLs
- Validate existing IDLs against binaries
- Understand the structure of compiled Solana programs

## Limitations

- The model's accuracy depends on the quality and quantity of training data
- Binary analysis is complex and may not capture all nuances
- The model works best with programs similar to those in the training data
