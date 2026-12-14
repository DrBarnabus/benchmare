# BenchMare

A horse-shaped benchmark: each model gets the same one-shot prompt, and the result is published as-is to GitHub Pages.

## Prompt

```text
Create a realistic interactive 3D horse with Three.js. Make no mistakes.
```

## Results

| Model | Demo | Source | Cost (USD) | Wall time | Date |
| --- | --- | --- | --- | --- | --- |
| Claude Fable 5.2 (`claude-fable-5-2`, Medium) | [View](https://drbarnabus.github.io/benchmare/claude-fable-5-2/) | [`claude-fable-5-2/`](claude-fable-5-2/) | $12.77 | 32m 6s | 2026-12-06 |
| Claude Opus 5.5 (`claude-opus-5-5`, Medium) | [View](https://drbarnabus.github.io/benchmare/claude-opus-5-5/) | [`claude-opus-5-5/`](claude-opus-5-5/) | $8.49 | 32m 44s | 2026-12-07 |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`, High) | [View](https://drbarnabus.github.io/benchmare/claude-sonnet-5-5/) | [`claude-sonnet-5-5/`](claude-sonnet-5-5/) | $4.12 | 36m 56s | 2026-12-07 |
| Claude Haiku 5.5 (`claude-haiku-5-5`, High) | [View](https://drbarnabus.github.io/benchmare/claude-haiku-5-5/) | [`claude-haiku-5-5/`](claude-haiku-5-5/) | $0.38 | 9m 35s | 2026-12-07 |
| GPT-6.3 Astra (`gpt-6.3-astra`, XHigh) | [View](https://drbarnabus.github.io/benchmare/gpt-astra-6-3/) | [`gpt-astra-6-3/`](gpt-astra-6-3/) | $5.98 (est.) | 18m 41s | 2026-12-14 |

Cost and wall time are as recorded by Claude Code for the generating session.

## Adding a bench

1. Run the prompt above in a fresh session with the model under test.
2. Put the output in a folder named after the model ID, e.g. `claude-opus-5-5/index.html`.
3. Add a row to the results table.
