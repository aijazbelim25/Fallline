# Local execution environment

Verified directly during project setup; this is not a portability guarantee.

- Windows 11, Git Bash tool shell.
- Node v24.18.0; npm 11.16.0; npm registry reachable.
- `python3` resolves to Hermes-managed CPython 3.14.9 and does not have the scientific/browser packages below. Do not install project dependencies into it.
- `py -3.12` selects Python 3.12 through the Windows Python launcher; the executable location varies by installation.
- The existing Python 3.12 environment can import NumPy 2.5.1, PyTorch 2.6.0+cu124, pytest, Playwright, and Pillow.
- PyTorch reports CUDA available and NVIDIA GeForce RTX 4060 Laptop GPU. The project must still support CPU execution and must not claim GPU training until an actual training run is recorded.
- Google Chrome exists at `C:/Program Files/Google/Chrome/Application/chrome.exe`.

The intended reproducibility path will pin project dependencies and document CPU commands. Environment discovery alone is not a completed simulation, trained model, benchmark, or browser test.
