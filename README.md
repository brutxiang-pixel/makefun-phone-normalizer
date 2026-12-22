# Fastest Phone Normalizer

Reads a file of phone numbers (one per line) and writes the normalized
form of each, one per line, ranked by CPU time after a correctness gate.
Node 22 standard library only, no network, no dependencies.

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/brutxiang-pixel/makefun-phone-normalizer/rank.svg)

![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/brutxiang-pixel/makefun-phone-normalizer/reward.svg)

Bounty: https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984

## Rules

- Separators (space, tab, `-`, `.`, `(`, `)`, `/`) are stripped.
- A leading `00` international prefix becomes `+`.
- A bare 10-digit North American number gets `+1` prepended; an 11-digit
  number starting with `1` gets `+` prepended.
- An extension suffix (`x123` or `ext. 123`) is preserved as `x123`.
- International numbers (`+` or `00` form) must have 7–15 digits and a
  country code not starting with `0`.
- Anything invalid produces an empty line (output line count always
  matches input line count).

## Examples

| Input | Output |
| --- | --- |
| `+1 (415) 555-2671` | `+14155552671` |
| `415.555.2671` | `+14155552671` |
| `(415) 555-2671 x123` | `+14155552671x123` |
| `0044 20 7946 0958` | `+442079460958` |
| `+86 138 0013 8000` | `+8613800138000` |
| `not a number` | *(empty line)* |

## Approach

One pass over the input `Buffer`, byte by byte: no regex, no per-line
strings or arrays. Digits and extension collect into fixed scratch
buffers and results write straight into one preallocated output `Buffer`;
a line that is provably invalid is skipped with a native `indexOf` jump
to its newline. The file is read once and written once.

## I/O

> Assumption (to confirm against the official kit): the input path comes
> from `argv[2]`, else `/input` if it exists, else stdin; the output path
> comes from `argv[3]`, else `/output` when a file input was used, else
> stdout.

```sh
node main.ts input.txt output.txt   # explicit paths
node main.ts                        # /input -> /output, or stdin -> stdout
```

## License

MIT — see [LICENSE](LICENSE).
