# clinical-evidence-rag

RAG-based clinical decision support assistant with verified citations.

This is our capstone project. The idea of our project is that when a clinician asks a medical question, the system searches a corpus of clinical evidence, and the LLM gives an answer **with citations**. Every citation is checked, so the user can see where each claim comes from and whether the source really supports it.

> **This project is for research and education only. It must not be used to make real clinical decisions for any topic, treatment, condition nor judgment.**

## How it works

The pipeline has these steps:

1. **Query expansion (UMLS)**: we expand the user's question with medical synonyms and concepts from UMLS, so the search finds more relevant documents.
2. **Retrieval (BM25 + pgvector)**: hybrid search: BM25 for keywords and pgvector (PostgreSQL) for semantic search with embeddings.
3. **Reranking (hybrid mode only)**: we reorder the retrieved passages and keep only the most relevant ones.
4. **Generation (LLM)**: the LLM writes the answer using only those passages and adds a citation ID to each claim.
5. **Citation-ID validation**: we check that every citation ID exists and points to a real passage that was retrieved. No invented citations.
6. **Claim-passage alignment (NLI)**: an NLI model checks whether the passage really supports the claim. If it does not, the claim is flagged.

## Data sources

| Source            | Use                                               | Status                                                                             |
| ----------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Clinical evidence | the corpus that the retrieval step searches       | 600 Open-Acess articles, split into 39,374 chunks, stored in PostgreSQL + pgvector |
| UMLS (NLM)        | medical synonyms and concepts for query expansion | accessed through the UMLS API                                                      |

The corpus is already loaded in the team database, so you do not need to ingest it to run the app. The ingestion code lives in `backend/ingestion/`.

## Tech stack

| Part               | Technology                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------- |
| Backend            | Python 3.12, FastAPI, Uvicorn, Pydantic                                                  |
| Frontend           | React 19, Vite                                                                           |
| Database           | PostgreSQL with pgvector                                                                 |
| LLM                | OpenAI API                                                                               |
| Medical vocabulary | UMLS API                                                                                 |
| Embeddings         | MedCPT Query and Article Encoders                                                        |
| Reranking          | MedCPT Cross-Encoder                                                                     |
| NLI                | `cross-encoder/nli-deberta-v3-base`                                                      |
| Auth               | Supabase Auth                                                                            |
| Deployment         | backend Docker image (`backend/dockerfile`), frontend on Vercel (`frontend/vercel.json`) |

The embedding, reranking and NLI models come from Hugging Face. See [Models](#models) for the full list and how to install them.

## Repository structure

```
clinical-evidence-rag/
├── backend/            # FastAPI app and RAG pipeline
│   ├── app/
│   │   ├── api/v1/          # HTTP endpoints: health, query, users and admin
│   │   ├── retrievers/      # dense (pgvector), BM25 and hybrid retrieval
│   │   ├── rerankers/       # MedCPT cross-encoder reranker
│   │   ├── generators/      # OpenAI answer generator
│   │   └── verifiers/       # NLI claim-passage verifier
│   ├── ingestion/           # fetches, chunks and embeds articles into the database
│   ├── tests/               # pytest tests
│   ├── requirements.txt     # API packages
│   ├── requirements-ml.txt  # torch and transformers, for the ML models
│   ├── requirements-dev.txt # requirements.txt plus the development tools
│   └── dockerfile           # backend image for deployment
├── frontend/           # React + Vite user interface
├── eval/               # benchmark questions, metrics code and results
├── scripts/            # helper scripts for setup and data loading
├── docs/               # documentation, notes, costs and decisions
├── site/               # project page published to GitHub Pages
├── .github/            # issue templates and CI workflows
├── .env.example        # example of environment variables
├── .pre-commit-config.yaml  # checks that run before every commit
└── ruff.toml           # Python lint and format settings
```

## Setup

What you need:

- Git, Python 3.12 and Node.js 22 (the guides install them)
- Keys for OpenAI and UMLS, a `DATABASE_URL` (PostgreSQL with pgvector) and the Supabase URL and anon key. Supabase and `DATABASE_URL` are always needed, because every user must sign in. OpenAI and UMLS are optional (see [Service keys](#service-keys)).

### macOS

**1. Install the tools.** You need [Homebrew](https://brew.sh) first.

```bash
xcode-select --install
brew install python@3.12 node@22
brew link --force --overwrite node@22
```

Open a new terminal and confirm: `python3.12 --version`, `node --version` (must start with `v22`) and `git --version`.

**2. Get the code and your local settings.**

```bash
git clone https://github.com/capstone-group-l/clinical-evidence-rag.git
cd clinical-evidence-rag
cp .env.example .env
```

**3. Backend.**

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -r requirements-ml.txt
```

`requirements-ml.txt` installs torch and transformers. You need them for dense and hybrid retrieval, reranking and NLI. You can skip them if you only use `RETRIEVER_MODE=fake` or `bm25`, `RERANK_MODE=off` and `VERIFIER_MODE=off`.

**4. Frontend.** In a second terminal, from the repository root:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Windows

Use PowerShell or VS Code terminal:

**1. Install the tools.**

```powershell
winget install Git.Git
winget install Python.Python.3.12
winget install OpenJS.NodeJS.22
```

Close PowerShell, open it again and confirm: `py -3.12 --version`, `node --version` (must start with `v22`) and `git --version`.

**2. Get the code and your local settings.**

```powershell
git clone https://github.com/capstone-group-l/clinical-evidence-rag.git
cd clinical-evidence-rag
copy .env.example .env
```

**3. Backend.**

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-ml.txt
```

If the activation fails with "running scripts is disabled on this system", allow local scripts for your user once, then activate again:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

**4. Frontend.** In a second PowerShell window, from the repository root:

```powershell
cd frontend
copy .env.example .env
npm install
npm run dev
```

### After setup (both systems)

- Fill in the empty values in `.env` as you get your keys.
- Open http://localhost:5173 to see the frontend.
- `(.venv)` at the start of the prompt means the virtual environment is active. A new terminal starts without it, so activate it again before running backend commands.

| Variable               | What it is                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`       | your key for the OpenAI API                                                                                                                    |
| `UMLS_API_KEY`         | your key for the UMLS API                                                                                                                      |
| `UMLS_ENABLED`         | enable UMLS query expansion for BM25 and hybrid retrieval (default is `true`)                                                                  |
| `DATABASE_URL`         | the connection string of your PostgreSQL database                                                                                              |
| `CORS_ORIGINS`         | the URL of the frontend (default is `http://localhost:5173`)                                                                                   |
| `RETRIEVER_MODE`       | `fake`, `dense`, `bm25` or `hybrid` (default is `fake`). All except `fake` need `DATABASE_URL`; `dense` and `hybrid` also need the ML packages |
| `RETRIEVER_CANDIDATES` | passages each retriever fetches in hybrid mode (default is `30`)                                                                               |
| `DENSE_DISTANCE`       | `cosine`, `euclidean` or `inner_product` (default is `cosine`)                                                                                 |
| `LLM_MODE`             | `stub` or `openai` (default is `stub`)                                                                                                         |
| `RERANK_MODE`          | `off` or `crossencoder` (default is `off`). Only used when `RETRIEVER_MODE=hybrid`                                                             |
| `RERANK_CANDIDATES`    | passages the reranker scores (default is `20`)                                                                                                 |
| `RERANK_TOP_K`         | passages returned, at most `RERANK_CANDIDATES` (default is `5`)                                                                                |
| `VERIFIER_MODE`        | `off` or `nli`, checks the answer against the passages (default is `off`)                                                                      |
| `SUPABASE_URL`         | your Supabase project URL, used to check sign-in tokens                                                                                        |
| `SUPABASE_ANON_KEY`    | your Supabase anon key                                                                                                                         |

The frontend reads `VITE_API_URL` (the backend URL, default is `http://localhost:8000`) from `frontend/.env`.

For sign-in it also reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `frontend/.env`.

Start the API from `backend/` with the venv active:

```bash
uvicorn app.main:app --reload
```

The API runs at http://localhost:8000. Open `/docs` for the interactive API docs. `/v1/health` returns `ok` as soon as the server is up. `/v1/ready` returns `503` while the models load and `200` when the API can answer questions.

Other frontend commands, from `frontend/`:

```bash
npm run build         # create the production build
npm run lint          # check the code with ESLint
npm run format        # format the code with Prettier
npm run format:check  # check the formatting without changing files
npm run preview       # preview the production build locally
npm test              # run the frontend tests (Vitest)
```

## Access and roles

Every page except sign-in and password reset needs an account, and every account must be approved by an admin.

1. **Sign up** on the login page with your email and a password, then confirm your email from the link Supabase sends.
2. **Wait for approval.** New accounts start as `pending`. Pending and rejected accounts cannot sign in. The app shows "waiting for admin approval" or "request was rejected", and the API answers `403`.
3. **Use the app.** An approved account has one of two roles:

| Role    | Can use                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------- |
| `user`  | Ask (`/`) and History (`/history`). Every question is saved with its citations and an audit log entry                       |
| `admin` | everything a `user` can, plus Users (`/admin/users`) and Requests (`/admin/requests`) to approve or reject pending accounts |

The first admin has to be set by hand in the Supabase SQL editor:

```sql
UPDATE users SET role = 'admin', status = 'approved' WHERE email = 'you@example.com';
```

## Service keys

| Service                     | Needed for                                         | Without it                                                                                            |
| --------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Supabase                    | sign-in, in the backend `.env` and `frontend/.env` | the frontend does not start and the API rejects every request                                         |
| PostgreSQL (`DATABASE_URL`) | user profiles, query history and the corpus        | nobody can sign in, and only `RETRIEVER_MODE=fake` works                                              |
| OpenAI                      | `LLM_MODE=openai`                                  | use `LLM_MODE=stub`, which returns a fixed test answer                                                |
| UMLS                        | query expansion in `bm25` and `hybrid` modes       | only synonyms already cached in the database are used; set `UMLS_ENABLED=false` to turn expansion off |

To test your keys, run these from the repository root with the `scripts` venv active (see [Installing the models](#installing-the-models)):

```bash
python scripts/check_database.py   # checks DATABASE_URL and the pgvector extension
python scripts/check_openai.py     # sends one short request to OpenAI
```

## Models

These are the models we use in the pipeline. They come from [Hugging Face](https://huggingface.co) and do not need an API key.

| Model                                                                                           | Pipeline step                 | What it does                                                            |
| ----------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| [`ncbi/MedCPT-Query-Encoder`](https://huggingface.co/ncbi/MedCPT-Query-Encoder)                 | Retrieval (pgvector)          | turns the clinician's question into an embedding                        |
| [`ncbi/MedCPT-Article-Encoder`](https://huggingface.co/ncbi/MedCPT-Article-Encoder)             | Retrieval (pgvector)          | turns the evidence passages into embeddings that we store in pgvector   |
| [`ncbi/MedCPT-Cross-Encoder`](https://huggingface.co/ncbi/MedCPT-Cross-Encoder)                 | Reranking                     | scores each question–passage pair so we keep the most relevant ones     |
| [`cross-encoder/nli-deberta-v3-base`](https://huggingface.co/cross-encoder/nli-deberta-v3-base) | Claim-passage alignment (NLI) | checks whether a passage supports, contradicts or is neutral to a claim |

The first run downloads the models to the Hugging Face cache (`~/.cache/huggingface/hub` on macOS, `%USERPROFILE%\.cache\huggingface\hub` on Windows). Later runs load them from there and work offline.

### Installing the models

The scripts in `scripts/` have their own virtual environment and `requirements.txt`. Run these commands from the repository root.

#### macOS

```bash
cd scripts
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python check_models.py
```

#### Windows

```powershell
cd scripts
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python check_models.py
```

`check_models.py` downloads each model the first time and loads it. It should print one `loaded <model> in <N>s` line per model.

The Article Encoder is only used during ingestion. The backend Docker image downloads the other three models when it is built, so it can run offline.

## Development tools (linting, formatting and pre-commit)

We use [pre-commit](https://pre-commit.com) to check the code automatically every time you run `git commit`. The checks are listed in `.pre-commit-config.yaml`:

| Check             | What it does                                                                           |
| ----------------- | -------------------------------------------------------------------------------------- |
| File hygiene      | removes trailing spaces, fixes line endings, checks YAML/TOML/JSON, finds private keys |
| Ruff              | lints and formats the Python code (settings in `ruff.toml`)                            |
| Prettier + ESLint | formats and lints the frontend code (settings in `frontend/`)                          |

If a check fails, the commit is stopped.

Do this setup **once**, after the steps above. Run the commands from the repository root.

### macOS

```bash
source backend/.venv/bin/activate
pip install -r backend/requirements-dev.txt
npm --prefix frontend install
pre-commit install
```

### Windows

```powershell
backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements-dev.txt
npm --prefix frontend install
pre-commit install
```

`requirements-dev.txt` installs everything in `requirements.txt` plus the development tools (pre-commit, Ruff, pytest and httpx). The `npm install` step is needed because the frontend checks use the ESLint and Prettier from `frontend/node_modules`.

Optional: run all the checks on every file once, to see the current state of the repository:

```bash
pre-commit run --all-files
```

Useful commands (with the venv active):

```bash
pre-commit run                # run the checks on your staged files without committing
pre-commit run --all-files    # run the checks on every file
ruff check backend            # lint the Python code
ruff format backend           # format the Python code
pytest                        # run the backend tests (from backend/)
```

The `Quality Checks` GitHub workflow (`.github/workflows/quality-checks.yml`) runs the same checks on every pull request: Ruff and pytest for the backend, and lint, format check, build and Vitest for the frontend.

## Evaluation

The `eval/` folder holds the benchmark questions, the metrics code and the results. We use them to measure two things: whether the answers are correct, and whether the citations really support the answers.

| File                 | What it is                                                                 |
| -------------------- | -------------------------------------------------------------------------- |
| `devset.jsonl`       | 100 benchmark questions, answerable and not, with the relevant chunk IDs   |
| `run_retrieval.py`   | runs one retrieval setup over the questions and saves it to `runs/`        |
| `score_retrieval.py` | scores every saved run (hit@k and precision@k)                             |
| `run_answers.py`     | runs the full pipeline with the current `.env` and saves to `answer_runs/` |
| `runs/`              | saved retrieval runs, one JSON file per setup                              |

Run them from the repository root, with the backend venv active and the ML packages installed:

```bash
python eval/run_retrieval.py run hybrid_rerank   # setups: dense_cosine, dense_inner_product, dense_euclidean, bm25, hybrid, hybrid_rerank
python eval/score_retrieval.py --k 5
python eval/run_answers.py
```
