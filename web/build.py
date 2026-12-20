"""Compatibility entry point for existing KhelBox build commands."""
from pathlib import Path
import subprocess

if __name__ == '__main__':
    subprocess.run(['node', Path(__file__).resolve().parents[1] / 'scripts/build.mjs'], check=True)
